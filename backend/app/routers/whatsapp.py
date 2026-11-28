"""FastAPI Router for WhatsApp Business Cloud API & Scheduled Reminders."""

import logging
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_

from app.config import settings
from app.database import get_db
from app.models.case import Case
from app.models.client import Client
from app.models.user import User, UserRole
from app.models.whatsapp import (
    WhatsAppContact,
    WhatsAppMessage,
    ScheduledReminder,
    WebhookEventLog,
    MessageDirection,
    MessageStatus,
    ReminderStatus,
)
from app.auth import get_current_user, require_admin, require_lawyer_or_admin, check_case_access
from app.services.whatsapp_service import (
    whatsapp_client,
    verify_webhook_signature,
    normalize_phone_number,
)

from app.services.ai_provider import get_ai_completion, LEGAL_SYSTEM_PROMPT

from app.schemas.whatsapp import (
    WhatsAppConfigStatus,
    SendMessageRequest,
    WhatsAppMessageResponse,
    WhatsAppContactResponse,
    ReminderCreate,
    ReminderResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/whatsapp", tags=["WhatsApp"])


def _check_contact_access(contact: WhatsAppContact, user: User, db: Session) -> bool:
    """Determines if the user is authorized to access this WhatsApp contact.
    - Admin: Full access to all firm conversations.
    - Staff: Strictly limited to contacts linked to clients where the staff member has tasks assigned.
             Unlinked contacts (client_id is None) are NEVER accessible to Staff.
    - Lawyer: Can access contacts linked to cases they are assigned to, or unlinked intake contacts.
    """
    if user.role == UserRole.ADMIN.value:
        return True

    if user.role == UserRole.STAFF.value:
        if not contact.client_id:
            return False
        from app.models.task import Task
        client_cases = db.query(Case).filter(Case.client_id == contact.client_id).all()
        case_ids = [c.id for c in client_cases]
        if not case_ids:
            return False
        has_task = (
            db.query(Task)
            .filter(
                Task.case_id.in_(case_ids),
                Task.assigned_to.ilike(f"%{user.full_name}%"),
            )
            .first()
            is not None
        )
        return has_task

    if user.role == UserRole.LAWYER.value:
        if not contact.client_id:
            return True
        client_cases = db.query(Case).filter(Case.client_id == contact.client_id).all()
        if not client_cases:
            return True
        return any(check_case_access(c, user, db) for c in client_cases)

    return False


# ─────────────────────────────────────────────────────────────────────────────
# 1. Meta Cloud API Webhook Handshake & Ingestion
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/webhook")
def meta_webhook_handshake(
    mode: Optional[str] = Query(None, alias="hub.mode"),
    verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
    challenge: Optional[str] = Query(None, alias="hub.challenge"),
):
    """Handles the Meta Webhook setup challenge verification.
    Meta docs: https://developers.facebook.com/docs/graph-api/webhooks/getting-started
    """
    if mode == "subscribe" and verify_token == settings.WHATSAPP_VERIFY_TOKEN:
        logger.info("[WhatsApp Webhook] Handshake verified successfully.")
        return Response(content=challenge, media_type="text/plain")

    logger.warning(f"[WhatsApp Webhook] Verification failed. Token received: {verify_token}")
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Webhook verification failed: Invalid verify token.",
    )


@router.post("/webhook")
async def meta_webhook_event_receiver(request: Request, db: Session = Depends(get_db)):
    """Receives and processes incoming WhatsApp messages and message status updates.
    Validates the X-Hub-Signature-256 header and implements idempotent deduplication.
    """
    raw_body = await request.body()
    signature_header = request.headers.get("X-Hub-Signature-256")
    is_mock_test = request.headers.get("X-Mock-Webhook", "").lower() in ("true", "1")

    # In production or live mode, fail closed if App Secret is missing or signature invalid
    if settings.is_production or settings.WHATSAPP_ENABLED:
        if not settings.WHATSAPP_APP_SECRET:
            logger.error("[WhatsApp Webhook] WHATSAPP_APP_SECRET is not configured on the server.")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="WhatsApp webhook secret is not configured.",
            )
        if not verify_webhook_signature(raw_body, signature_header):
            logger.warning("[WhatsApp Webhook] Rejected payload due to invalid or missing HMAC signature.")
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid or missing webhook signature.",
            )
    else:
        # Development / test environment
        if settings.WHATSAPP_APP_SECRET:
            if not verify_webhook_signature(raw_body, signature_header):
                logger.warning("[WhatsApp Webhook] Rejected payload due to invalid HMAC signature.")
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Invalid webhook signature.",
                )
        elif not is_mock_test and not signature_header:
            logger.warning("[WhatsApp Webhook] Rejected unsigned request in dev without X-Mock-Webhook header.")
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing webhook signature. Set X-Mock-Webhook: true for local test payloads.",
            )

    try:
        payload = await request.json()
    except Exception:
        return Response(status_code=status.HTTP_200_OK)

    # Process Meta Webhook Payload
    entries = payload.get("entry", [])
    for entry in entries:
        changes = entry.get("changes", [])
        for change in changes:
            value = change.get("value", {})
            if change.get("field") != "messages":
                continue

            # 1. Process Message Status Updates (sent, delivered, read, failed)
            STATUS_RANKS = {
                "pending": 0,
                "mock_sent": 1,
                "sent": 2,
                "delivered": 3,
                "read": 4,
            }
            statuses = value.get("statuses", [])
            for st in statuses:
                wamid = st.get("id")
                new_status = st.get("status")  # sent, delivered, read, failed
                event_key = f"status_{wamid}_{new_status}"

                # Idempotency check
                if db.query(WebhookEventLog).filter(WebhookEventLog.event_id == event_key).first():
                    continue

                db.add(WebhookEventLog(event_id=event_key, event_type="status"))
                db.flush()

                msg = db.query(WhatsAppMessage).filter(WhatsAppMessage.wamid == wamid).first()
                if msg:
                    now = datetime.now(timezone.utc)
                    if new_status == "delivered":
                        msg.delivered_at = now
                    elif new_status == "read":
                        msg.read_at = now
                        if not msg.delivered_at:
                            msg.delivered_at = now
                    elif new_status == "failed":
                        errors = st.get("errors", [])
                        if errors:
                            msg.error_message = errors[0].get("message")

                    # Status progression guard: never regress higher status (e.g. read -> delivered or sent)
                    current_rank = STATUS_RANKS.get(msg.status, 0)
                    new_rank = STATUS_RANKS.get(new_status, 0)
                    if new_status == "failed":
                        # Only transition to failed if message was not already delivered or read
                        if current_rank < STATUS_RANKS["delivered"]:
                            msg.status = "failed"
                    elif new_rank > current_rank:
                        msg.status = new_status

                    db.commit()

            # 2. Process Inbound Messages
            incoming_messages = value.get("messages", [])
            contacts_data = value.get("contacts", [])
            contact_names = {c.get("wa_id"): c.get("profile", {}).get("name") for c in contacts_data}

            for incoming in incoming_messages:
                msg_id = incoming.get("id")
                from_phone = incoming.get("from")
                msg_type = incoming.get("type")
                event_key = f"msg_{msg_id}"

                # Idempotency check
                if db.query(WebhookEventLog).filter(WebhookEventLog.event_id == event_key).first():
                    continue

                db.add(WebhookEventLog(event_id=event_key, event_type="message"))
                db.flush()

                # Extract text content
                text_body = ""
                if msg_type == "text":
                    text_body = incoming.get("text", {}).get("body", "").strip()
                elif msg_type == "button":
                    text_body = incoming.get("button", {}).get("text", "").strip()
                elif msg_type == "interactive":
                    text_body = incoming.get("interactive", {}).get("button_reply", {}).get("title", "")
                else:
                    text_body = f"[{msg_type} message received]"

                # Find or create contact by normalized phone
                norm_phone = normalize_phone_number(from_phone)
                contact = db.query(WhatsAppContact).filter(
                    WhatsAppContact.phone_number == norm_phone
                ).first()

                now = datetime.now(timezone.utc)
                if not contact:
                    # Attempt mapping to an existing client with this phone number
                    linked_client = None
                    clients = db.query(Client).all()
                    for cl in clients:
                        if cl.phone and normalize_phone_number(cl.phone) == norm_phone:
                            linked_client = cl
                            break

                    contact = WhatsAppContact(
                        phone_number=norm_phone,
                        wa_id=from_phone,
                        display_name=contact_names.get(from_phone) or (linked_client.name if linked_client else f"+{norm_phone}"),
                        client_id=linked_client.id if linked_client else None,
                        opt_in_status=True,
                        opt_in_source="Inbound Message",
                        opt_in_timestamp=now,
                        last_incoming_at=now,
                    )
                    db.add(contact)
                    db.flush()
                else:
                    contact.last_incoming_at = now
                    if not contact.wa_id:
                        contact.wa_id = from_phone

                # Opt-out / Opt-in detection
                clean_upper = text_body.strip().upper()
                if clean_upper in ("STOP", "UNSUBSCRIBE", "CANCEL"):
                    contact.opt_in_status = False
                    contact.opt_out_timestamp = now
                    logger.info(f"[WhatsApp Opt-Out] Contact {contact.phone_number} opted out.")
                elif clean_upper in ("START", "UNSTOP", "YES"):
                    contact.opt_in_status = True
                    contact.opt_out_timestamp = None
                    contact.opt_in_timestamp = now
                    logger.info(f"[WhatsApp Re-Opt-In] Contact {contact.phone_number} re-opted in.")

                # Persist message
                msg = WhatsAppMessage(
                    wamid=msg_id,
                    contact_id=contact.id,
                    direction=MessageDirection.INBOUND.value,
                    message_type=msg_type,
                    content=text_body,
                    status=MessageStatus.DELIVERED.value,
                    timestamp=now,
                    delivered_at=now,
                )
                db.add(msg)
                db.commit()

                # AI WhatsApp auto-reply
                if (
                    contact.opt_in_status
                    and msg_type == "text"
                    and text_body
                    and clean_upper not in ("STOP", "UNSUBSCRIBE", "CANCEL", "START", "UNSTOP", "YES")
                ):
                    try:
                        ai_messages = [
                            {
                                "role": "system",
                                "content": (
                                    LEGAL_SYSTEM_PROMPT
                                    + "\nYou are CaseMate AI, the WhatsApp assistant for a law firm. "
                                    "Help clients with general case-management questions and collect "
                                    "information for their lawyer. Never provide definitive legal advice, "
                                    "invent case updates, hearing dates, or claim access to records you "
                                    "have not been given. If the question needs a lawyer, ask the client "
                                    "to wait for their lawyer to respond."
                                ),
                            },
                            {
                                "role": "user",
                                "content": text_body,
                            },
                        ]

                        ai_reply = get_ai_completion(ai_messages)

                        result = whatsapp_client.send_text_message(
                            contact.phone_number,
                            ai_reply,
                        )

                        if result.get("success"):
                            outgoing = WhatsAppMessage(
                                wamid=result.get("wamid"),
                                contact_id=contact.id,
                                direction=MessageDirection.OUTBOUND.value,
                                message_type="text",
                                content=ai_reply,
                                status=(
                                    MessageStatus.MOCK_SENT.value
                                    if result.get("mock")
                                    else MessageStatus.SENT.value
                                ),
                                timestamp=datetime.now(timezone.utc),
                            )
                            db.add(outgoing)
                            db.commit()
                        else:
                            logger.error("WhatsApp AI reply failed: %s", result.get("message"))

                    except Exception:
                        db.rollback()
                        logger.exception("WhatsApp AI auto-reply failed")

    return Response(content="EVENT_RECEIVED", status_code=status.HTTP_200_OK)


# ─────────────────────────────────────────────────────────────────────────────
# 2. Configuration & Diagnostics
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/config", response_model=WhatsAppConfigStatus)
def get_whatsapp_config(current_user: User = Depends(get_current_user)):
    """Retrieves WhatsApp integration configuration state (no secrets returned)."""
    is_conf = settings.is_whatsapp_configured
    msg = ""
    if not is_conf:
        msg = "WhatsApp Business Cloud API is not configured. Set phone number ID and access token in backend/.env."

    return WhatsAppConfigStatus(
        enabled=settings.WHATSAPP_ENABLED,
        configured=is_conf,
        api_version=settings.WHATSAPP_API_VERSION,
        phone_number_id=settings.WHATSAPP_PHONE_NUMBER_ID if settings.WHATSAPP_PHONE_NUMBER_ID else None,
        business_account_id=settings.WHATSAPP_BUSINESS_ACCOUNT_ID if settings.WHATSAPP_BUSINESS_ACCOUNT_ID else None,
        webhook_url=settings.WHATSAPP_WEBHOOK_URL,
        message=msg,
    )


@router.post("/config/test")
def test_whatsapp_connection(current_user: User = Depends(require_admin)):
    """Validates connectivity to Meta Graph API. Restricted to Administrators."""
    result = whatsapp_client.test_connection()
    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY if whatsapp_client.is_configured else status.HTTP_400_BAD_REQUEST,
            detail=result.get("message", "Failed to connect to Meta WhatsApp Cloud API."),
        )
    return result


# ─────────────────────────────────────────────────────────────────────────────
# 3. Conversations & Messages
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/conversations", response_model=List[WhatsAppContactResponse])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists all WhatsApp conversations with last message, unread count, and 24h window status."""
    contacts = db.query(WhatsAppContact).order_by(desc(WhatsAppContact.updated_at)).all()
    results = []

    for c in contacts:
        # Check authorization (Staff can only view contacts of assigned matters; unlinked are hidden from Staff)
        if not _check_contact_access(c, current_user, db):
            continue

        # Get latest message
        last_msg = (
            db.query(WhatsAppMessage)
            .filter(WhatsAppMessage.contact_id == c.id)
            .order_by(desc(WhatsAppMessage.timestamp))
            .first()
        )

        results.append(
            WhatsAppContactResponse(
                id=c.id,
                phone_number=c.phone_number,
                display_name=c.display_name,
                client_id=c.client_id,
                client_name=c.client.name if c.client else None,
                opt_in_status=c.opt_in_status,
                opt_in_timestamp=c.opt_in_timestamp,
                opt_out_timestamp=c.opt_out_timestamp,
                is_within_24h_window=c.is_within_24h_window(),
                last_incoming_at=c.last_incoming_at,
                unread_count=0,
                last_message=last_msg.content if last_msg else None,
                last_message_time=last_msg.timestamp if last_msg else None,
            )
        )

    return results


@router.get("/conversations/{contact_id}/messages", response_model=List[WhatsAppMessageResponse])
def get_conversation_messages(
    contact_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves all message history for a specific WhatsApp contact."""
    contact = db.query(WhatsAppContact).filter(WhatsAppContact.id == contact_id).first()
    if not contact:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Contact with ID {contact_id} not found.",
        )

    # Enforce role and matter authorization for staff and lawyers
    if not _check_contact_access(contact, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You are not authorized to view messages for this contact.",
        )

    messages = (
        db.query(WhatsAppMessage)
        .filter(WhatsAppMessage.contact_id == contact_id)
        .order_by(WhatsAppMessage.timestamp.asc())
        .all()
    )
    return messages


@router.post("/messages/send", response_model=WhatsAppMessageResponse)
def send_message(
    payload: SendMessageRequest,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Sends a freeform text message (if within 24h window) or pre-approved template message."""
    # 0. Enforce system feature gate
    if not settings.WHATSAPP_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WhatsApp messaging is currently disabled in system configuration (WHATSAPP_ENABLED=false).",
        )

    contact: Optional[WhatsAppContact] = None
    if payload.contact_id:
        contact = db.query(WhatsAppContact).filter(WhatsAppContact.id == payload.contact_id).first()
    elif payload.phone_number:
        norm = normalize_phone_number(payload.phone_number)
        contact = db.query(WhatsAppContact).filter(WhatsAppContact.phone_number == norm).first()

    if not contact:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found. Provide a valid contact_id or existing phone_number.",
        )

    # 1. Enforce Case-Level Authorization
    if payload.case_id:
        case = db.query(Case).filter(Case.id == payload.case_id).first()
        if not case:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Referenced case ID {payload.case_id} not found.",
            )
        if not check_case_access(case, current_user, db):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. You are not authorized to send messages for this case.",
            )
        if contact.client_id and contact.client_id != case.client_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Contact client does not match the referenced case.",
            )
    elif contact.client_id and current_user.role == UserRole.LAWYER.value:
        client_cases = db.query(Case).filter(Case.client_id == contact.client_id).all()
        if client_cases and not any(check_case_access(c, current_user, db) for c in client_cases):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. You are not assigned to any matters for this client.",
            )

    # 2. Check Opt-In Consent
    if not contact.opt_in_status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Contact {contact.phone_number} has opted out of WhatsApp communications (STOP received). Cannot send message.",
        )

    # 3. Check 24-hour Customer Service Window
    is_template = payload.message_type == "template" or bool(payload.template_name)
    if not is_template and not contact.is_within_24h_window():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Meta Policy Violation: The 24-hour customer service window for this contact is closed. "
                "Only pre-approved WhatsApp template messages are permitted outside this window."
            ),
        )

    # 4. Send message via Meta Cloud API
    now = datetime.now(timezone.utc)
    if is_template:
        template_name = payload.template_name or "case_notification"
        res = whatsapp_client.send_template_message(
            recipient_phone=contact.phone_number,
            template_name=template_name,
            body_parameters=payload.template_parameters or [payload.content],
        )
    else:
        res = whatsapp_client.send_text_message(
            recipient_phone=contact.phone_number,
            text=payload.content,
        )

    if not res.get("success"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Meta API error: {res.get('message', 'Failed to send message')}",
        )

    # 5. Save outbound record (never save mock simulation as real 'sent')
    is_mock = bool(res.get("mock"))
    msg_status = MessageStatus.MOCK_SENT.value if is_mock else MessageStatus.SENT.value

    new_msg = WhatsAppMessage(
        wamid=res.get("wamid"),
        contact_id=contact.id,
        case_id=payload.case_id,
        user_id=current_user.id,
        direction=MessageDirection.OUTBOUND.value,
        message_type="template" if is_template else "text",
        content=payload.content,
        template_name=payload.template_name,
        status=msg_status,
        timestamp=now,
    )
    db.add(new_msg)
    contact.updated_at = now
    db.commit()
    db.refresh(new_msg)

    return new_msg


# ─────────────────────────────────────────────────────────────────────────────
# 4. Scheduled Reminders
# ─────────────────────────────────────────────────────────────────────────────

def _serialize_reminder(r: ScheduledReminder) -> ReminderResponse:
    return ReminderResponse(
        id=r.id,
        case_id=r.case_id,
        case_number=r.case.case_number if r.case else None,
        case_title=r.case.title if r.case else None,
        client_id=r.client_id,
        client_name=r.client.name if r.client else None,
        client_phone=r.client.phone if r.client else None,
        task_id=r.task_id,
        reminder_type=r.reminder_type,
        scheduled_for=r.scheduled_for,
        channel=r.channel,
        status=r.status,
        message_text=r.message_text,
        template_key=r.template_key,
        retry_count=r.retry_count,
        last_error=r.last_error,
        sent_at=r.sent_at,
        created_at=r.created_at,
    )


@router.get("/reminders", response_model=List[ReminderResponse])
def list_reminders(
    status_filter: Optional[str] = Query(None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists scheduled client reminders with status filtering and RBAC scoping."""
    query = db.query(ScheduledReminder).order_by(ScheduledReminder.scheduled_for.desc())

    if status_filter and status_filter.lower() != "all":
        query = query.filter(ScheduledReminder.status.ilike(status_filter.strip()))

    # Staff Scoping
    if current_user.role == UserRole.STAFF.value:
        from app.models.task import Task
        staff_case_ids = [
            t.case_id for t in db.query(Task).filter(
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
                Task.case_id.isnot(None),
            ).all()
        ]
        query = query.filter(ScheduledReminder.case_id.in_(staff_case_ids) if staff_case_ids else False)

    reminders = query.all()
    return [_serialize_reminder(r) for r in reminders]


@router.post("/reminders", response_model=ReminderResponse, status_code=status.HTTP_201_CREATED)
def create_reminder(
    payload: ReminderCreate,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Schedules a new WhatsApp client reminder linked to a verified Case and Client."""
    # 0. Enforce system feature gate
    if not settings.WHATSAPP_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WhatsApp reminder creation is disabled in system configuration (WHATSAPP_ENABLED=false).",
        )

    # 1. Verify Case exists and caller is authorized
    legal_case = db.query(Case).filter(Case.id == payload.case_id).first()
    if not legal_case:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Referenced case ID {payload.case_id} does not exist.",
        )
    if not check_case_access(legal_case, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You are not authorized to schedule reminders for this case.",
        )

    client = db.query(Client).filter(Client.id == payload.client_id).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Referenced client ID '{payload.client_id}' does not exist.",
        )

    if legal_case.client_id != payload.client_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Client ID does not match the client associated with the referenced case.",
        )

    reminder = ScheduledReminder(
        case_id=payload.case_id,
        client_id=payload.client_id,
        task_id=payload.task_id,
        reminder_type=payload.reminder_type,
        scheduled_for=payload.scheduled_for,
        channel="WhatsApp",
        status=ReminderStatus.SCHEDULED.value,
        message_text=payload.message_text.strip(),
        template_key=payload.template_key,
    )
    db.add(reminder)
    db.commit()
    db.refresh(reminder)

    return _serialize_reminder(reminder)


@router.post("/reminders/{reminder_id}/send-now", response_model=ReminderResponse)
def send_reminder_now(
    reminder_id: int,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Immediately dispatches a scheduled reminder via the WhatsApp API."""
    # 0. Enforce system feature gate
    if not settings.WHATSAPP_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="WhatsApp reminder dispatch is disabled in system configuration (WHATSAPP_ENABLED=false).",
        )

    reminder = db.query(ScheduledReminder).filter(ScheduledReminder.id == reminder_id).first()
    if not reminder:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Reminder with ID {reminder_id} not found.",
        )

    # 1. Enforce Case-Level Authorization
    if not check_case_access(reminder.case, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You are not authorized to dispatch reminders for this case.",
        )

    client = reminder.client
    if not client or not client.phone:
        reminder.status = ReminderStatus.FAILED.value
        reminder.last_error = "Client record does not have a valid phone number."
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=reminder.last_error,
        )

    # Find or create contact
    norm_phone = normalize_phone_number(client.phone)
    contact = db.query(WhatsAppContact).filter(WhatsAppContact.phone_number == norm_phone).first()
    now = datetime.now(timezone.utc)

    if not contact:
        contact = WhatsAppContact(
            phone_number=norm_phone,
            display_name=client.contact or client.name,
            client_id=client.id,
            opt_in_status=True,
            opt_in_source="Client Intake",
            opt_in_timestamp=now,
        )
        db.add(contact)
        db.flush()

    if not contact.opt_in_status:
        reminder.status = ReminderStatus.FAILED.value
        reminder.last_error = "Client has opted out of WhatsApp messages."
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=reminder.last_error,
        )

    # Dispatches template if outside window, or text if within window
    is_window_active = contact.is_within_24h_window()
    if is_window_active:
        res = whatsapp_client.send_text_message(contact.phone_number, reminder.message_text)
    else:
        # Standard Meta WhatsApp template parameters
        tpl = reminder.template_key or "hearing"
        if tpl == "hearing":
            hearing_date = reminder.case.next_hearing_date if (reminder.case and reminder.case.next_hearing_date) else reminder.scheduled_for.strftime("%Y-%m-%d")
            court_name = reminder.case.court_name if (reminder.case and reminder.case.court_name) else "Local Court"
            body_parameters = [
                client.contact or client.name,
                reminder.case.case_number if reminder.case else "Case",
                hearing_date,
                "9:30 AM",
                court_name,
            ]
        else:
            body_parameters = [
                client.contact or client.name,
                reminder.case.case_number if reminder.case else "matter",
            ]

        res = whatsapp_client.send_template_message(
            recipient_phone=contact.phone_number,
            template_name=tpl,
            body_parameters=body_parameters,
        )

    if not res.get("success"):
        reminder.status = ReminderStatus.FAILED.value
        reminder.last_error = res.get("message", "API send failed")
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to dispatch WhatsApp reminder: {reminder.last_error}",
        )

    # Explicitly separate simulation from live dispatch
    is_mock = bool(res.get("mock"))
    msg_status = MessageStatus.MOCK_SENT.value if is_mock else MessageStatus.SENT.value
    rem_status = ReminderStatus.SIMULATED.value if is_mock else ReminderStatus.SENT.value

    # Persist sent message and mark reminder sent/simulated
    msg = WhatsAppMessage(
        wamid=res.get("wamid"),
        contact_id=contact.id,
        case_id=reminder.case_id,
        user_id=current_user.id,
        direction=MessageDirection.OUTBOUND.value,
        message_type="text" if is_window_active else "template",
        content=reminder.message_text,
        template_name=reminder.template_key if not is_window_active else None,
        status=msg_status,
        timestamp=now,
    )
    db.add(msg)
    db.flush()

    reminder.status = rem_status
    reminder.sent_at = now
    reminder.message_id = msg.id
    reminder.last_error = None
    db.commit()
    db.refresh(reminder)

    return _serialize_reminder(reminder)


@router.delete("/reminders/{reminder_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_reminder(
    reminder_id: int,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Cancels and removes a scheduled reminder."""
    reminder = db.query(ScheduledReminder).filter(ScheduledReminder.id == reminder_id).first()
    if not reminder:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Reminder with ID {reminder_id} not found.",
        )

    # Enforce Case-Level Authorization
    if not check_case_access(reminder.case, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You are not authorized to cancel reminders for this case.",
        )

    db.delete(reminder)
    db.commit()
    return None

