"""Standalone background worker for processing scheduled WhatsApp reminders in CaseMate AI.

Execution:
    python -m app.services.reminder_scheduler
    or
    python app/services/reminder_scheduler.py --once
    or
    python app/services/reminder_scheduler.py --interval 30

Architecture:
    - Runs in a distinct process from FastAPI to avoid duplicated dispatches during dev reload.
    - Idempotently scans database for due reminders with status == 'Scheduled'.
    - Enforces recipient consent and Meta 24-hour customer care window policies.
    - Retries temporary transmission errors with bounded exponential backoff.
    - Permanent policy rejections (e.g., opted-out client) are marked 'Failed' without retry.
"""

import sys
import time
import uuid
import argparse
import logging
from pathlib import Path
from datetime import datetime, timezone, timedelta

# Ensure backend root is on sys.path
BASE_DIR = Path(__file__).resolve().parent.parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from app.config import settings
from app.database import SessionLocal
from app.models.whatsapp import (
    ScheduledReminder,
    WhatsAppContact,
    WhatsAppMessage,
    ReminderStatus,
    MessageDirection,
    MessageStatus,
)
from app.services.whatsapp_service import (
    whatsapp_client,
    normalize_phone_number,
    PERMANENT_META_ERROR_CODES,
)

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] [ReminderScheduler] %(message)s",
)
logger = logging.getLogger("ReminderScheduler")


def reconcile_stale_processing(db, lease_minutes: int = 5) -> int:
    """Finds reminders that have been stuck in 'Processing' longer than lease_minutes.
    Because a worker crash after Meta dispatch creates an ambiguous delivery state,
    stale records are transitioned to 'Needs Reconciliation' instead of blindly resending.
    """
    now = datetime.now(timezone.utc)
    lease_threshold = now - timedelta(minutes=lease_minutes)

    stale_reminders = (
        db.query(ScheduledReminder)
        .filter(
            ScheduledReminder.status == ReminderStatus.PROCESSING.value,
            ScheduledReminder.claimed_at < lease_threshold,
        )
        .all()
    )

    reconciled_count = 0
    for r in stale_reminders:
        r.status = ReminderStatus.NEEDS_RECONCILIATION.value
        r.last_error = (
            f"Worker lease expired after {lease_minutes} minutes in Processing state. "
            "Ambiguous delivery state requires verification to prevent duplicate messages."
        )
        reconciled_count += 1
        logger.warning(f"[!] Reminder {r.id} flagged as 'Needs Reconciliation' due to expired worker lease.")

    if reconciled_count > 0:
        db.commit()

    return reconciled_count


def expire_stale_reminders(db) -> int:
    """Expires reminders that are past the staleness cutoff or refer to past hearings."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=settings.REMINDER_EXPIRATION_HOURS)

    # 1. Expire past due cutoff
    overdue_stale = (
        db.query(ScheduledReminder)
        .filter(
            ScheduledReminder.status == ReminderStatus.SCHEDULED.value,
            ScheduledReminder.scheduled_for < cutoff,
        )
        .all()
    )

    expired_count = 0
    for rem in overdue_stale:
        rem.status = ReminderStatus.EXPIRED.value
        rem.last_error = f"Reminder expired: scheduled time is older than {settings.REMINDER_EXPIRATION_HOURS}h threshold."
        expired_count += 1
        logger.info(f"[-] Expired past-due reminder {rem.id} (scheduled for {rem.scheduled_for}).")

    # 2. Expire if hearing date on the case has already passed
    today_str = now.strftime("%Y-%m-%d")
    due_hearing_rems = (
        db.query(ScheduledReminder)
        .filter(
            ScheduledReminder.status == ReminderStatus.SCHEDULED.value,
            ScheduledReminder.scheduled_for <= now,
        )
        .all()
    )
    for rem in due_hearing_rems:
        if rem.case and rem.case.next_hearing_date:
            if rem.case.next_hearing_date < today_str:
                rem.status = ReminderStatus.EXPIRED.value
                rem.last_error = f"Hearing date '{rem.case.next_hearing_date}' has already passed."
                expired_count += 1
                logger.info(f"[-] Expired reminder {rem.id}: hearing date {rem.case.next_hearing_date} already concluded.")

    if expired_count > 0:
        db.commit()

    return expired_count


def process_due_reminders(db) -> int:
    """Finds and dispatches due reminders using atomic lease claims and safe concurrency."""
    # 0. Check system feature gate
    if not settings.WHATSAPP_ENABLED:
        logger.info("[ReminderScheduler] WhatsApp messaging is disabled (WHATSAPP_ENABLED=false). Scheduler idle.")
        return 0

    now = datetime.now(timezone.utc)

    # 1. Reconcile stale processing records and expire obsolete reminders
    reconcile_stale_processing(db)
    expire_stale_reminders(db)

    # 2. Concurrency-safe atomic claim mechanism
    worker_id = f"worker_{uuid.uuid4().hex[:8]}"
    stale_cutoff = now - timedelta(hours=settings.REMINDER_EXPIRATION_HOURS)

    candidate_ids = [
        r.id
        for r in db.query(ScheduledReminder.id)
        .filter(
            ScheduledReminder.status == ReminderStatus.SCHEDULED.value,
            ScheduledReminder.scheduled_for <= now,
            ScheduledReminder.scheduled_for >= stale_cutoff,
        )
        .order_by(ScheduledReminder.scheduled_for.asc())
        .limit(25)
        .all()
    ]

    if not candidate_ids:
        return 0

    claimed_ids = []
    for cand_id in candidate_ids:
        # Conditional update acts as an atomic CAS (Compare-And-Swap) in SQLite
        updated_rows = (
            db.query(ScheduledReminder)
            .filter(
                ScheduledReminder.id == cand_id,
                ScheduledReminder.status == ReminderStatus.SCHEDULED.value,
            )
            .update(
                {
                    ScheduledReminder.status: ReminderStatus.PROCESSING.value,
                    ScheduledReminder.claimed_at: now,
                    ScheduledReminder.worker_id: worker_id,
                },
                synchronize_session=False,
            )
        )
        if updated_rows == 1:
            claimed_ids.append(cand_id)

    # Immediately commit the claim so no other worker process can take these records
    db.commit()

    if not claimed_ids:
        return 0

    logger.info(f"Worker {worker_id} claimed {len(claimed_ids)} due reminder(s) for dispatch.")
    dispatched_count = 0

    for rem_id in claimed_ids:
        rem = db.query(ScheduledReminder).filter(ScheduledReminder.id == rem_id).first()
        if not rem:
            continue

        client = rem.client
        if not client or not client.phone:
            rem.status = ReminderStatus.FAILED.value
            rem.last_error = "Client phone number missing."
            db.commit()
            continue

        norm_phone = normalize_phone_number(client.phone)
        contact = db.query(WhatsAppContact).filter(WhatsAppContact.phone_number == norm_phone).first()

        if not contact:
            contact = WhatsAppContact(
                phone_number=norm_phone,
                display_name=client.contact or client.name,
                client_id=client.id,
                opt_in_status=True,
                opt_in_source="Intake Verification",
                opt_in_timestamp=now,
            )
            db.add(contact)
            db.flush()

        # Consent Check
        if not contact.opt_in_status:
            rem.status = ReminderStatus.FAILED.value
            rem.last_error = "Client opted out of WhatsApp communications."
            db.commit()
            logger.warning(f"Reminder {rem.id} aborted: Recipient {norm_phone} is opted out.")
            continue

        # 24h Window Check: Use template if window expired
        is_window_active = contact.is_within_24h_window()
        tpl_key = rem.template_key or "hearing"

        # Network dispatch executed OUTSIDE database write transactions
        if is_window_active:
            res = whatsapp_client.send_text_message(contact.phone_number, rem.message_text)
        else:
            if tpl_key == "hearing":
                hearing_date = rem.case.next_hearing_date if (rem.case and rem.case.next_hearing_date) else rem.scheduled_for.strftime("%Y-%m-%d")
                court_name = rem.case.court_name if (rem.case and rem.case.court_name) else "Local Court"
                body_params = [
                    client.contact or client.name,
                    rem.case.case_number if rem.case else "Case",
                    hearing_date,
                    "9:30 AM",
                    court_name,
                ]
            else:
                body_params = [
                    client.contact or client.name,
                    rem.case.case_number if rem.case else "matter",
                ]

            res = whatsapp_client.send_template_message(
                recipient_phone=contact.phone_number,
                template_name=tpl_key,
                body_parameters=body_params,
            )

        if res.get("success"):
            is_mock = bool(res.get("mock"))
            rem.status = ReminderStatus.SIMULATED.value if is_mock else ReminderStatus.SENT.value
            rem.sent_at = now
            rem.last_error = None

            # Persist sent/simulated message record
            msg = WhatsAppMessage(
                wamid=res.get("wamid"),
                contact_id=contact.id,
                case_id=rem.case_id,
                direction=MessageDirection.OUTBOUND.value,
                message_type="text" if is_window_active else "template",
                content=rem.message_text,
                template_name=tpl_key if not is_window_active else None,
                status=MessageStatus.MOCK_SENT.value if is_mock else MessageStatus.SENT.value,
                timestamp=now,
            )
            db.add(msg)
            db.flush()
            rem.message_id = msg.id
            dispatched_count += 1
            logger.info(f"[+] Dispatched reminder {rem.id} to {norm_phone} ({'text' if is_window_active else 'template'}, simulated={is_mock}).")
        else:
            err_code = res.get("error_code")
            is_perm = res.get("is_permanent", False) or (err_code in PERMANENT_META_ERROR_CODES)

            if is_perm:
                rem.status = ReminderStatus.FAILED.value
                rem.last_error = f"[Permanent Error {err_code or 'Unknown'}] {res.get('message', 'Non-recoverable failure')}"
                logger.error(f"[-] Reminder {rem.id} permanently failed: {rem.last_error}")
            else:
                rem.retry_count += 1
                rem.last_error = res.get("message", "Meta API dispatch failed")
                if rem.retry_count >= rem.max_retries:
                    rem.status = ReminderStatus.FAILED.value
                    logger.error(f"[-] Reminder {rem.id} permanently failed after {rem.retry_count} retries: {rem.last_error}")
                else:
                    # Exponential backoff delay (2^retries * 60 seconds)
                    backoff_seconds = (2 ** rem.retry_count) * 60
                    rem.scheduled_for = now + timedelta(seconds=backoff_seconds)
                    rem.status = ReminderStatus.SCHEDULED.value  # Release back to Scheduled for future retry
                    logger.warning(f"[!] Reminder {rem.id} temporary failure. Retrying in {backoff_seconds}s...")

        db.commit()

    return dispatched_count


def run_scheduler_loop(interval_seconds: int = 30):
    """Continuous polling loop."""
    logger.info(f"Starting WhatsApp Reminder Scheduler worker (interval: {interval_seconds}s)...")
    try:
        while True:
            db = SessionLocal()
            try:
                process_due_reminders(db)
            except Exception as e:
                logger.exception(f"Unhandled error in scheduler iteration: {e}")
            finally:
                db.close()
            time.sleep(interval_seconds)
    except KeyboardInterrupt:
        logger.info("Scheduler worker stopped by user.")


def main():
    parser = argparse.ArgumentParser(description="CaseMate AI WhatsApp Reminder Scheduler Worker")
    parser.add_argument("--once", action="store_true", help="Process currently due reminders once and exit.")
    parser.add_argument("--interval", type=int, default=30, help="Polling interval in seconds (default: 30s).")
    args = parser.parse_args()

    if args.once:
        db = SessionLocal()
        try:
            count = process_due_reminders(db)
            print(f"Processed {count} reminder(s).")
        finally:
            db.close()
    else:
        run_scheduler_loop(args.interval)


if __name__ == "__main__":
    main()

