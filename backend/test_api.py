"""Comprehensive test suite for CaseMate AI FastAPI backend with Authentication & RBAC."""

import pytest
from datetime import timedelta
from fastapi.testclient import TestClient

from app.main import app
from app.seed import seed_database
from app.database import engine, Base, SessionLocal
from app.models.user import User, UserRole
from app.auth import hash_password, create_access_token

client = TestClient(app)

# Global test auth headers
admin_headers = {}
lawyer_headers = {}
staff_headers = {}


def setup_module():
    """Ensure database is seeded with initial demo data and test users."""
    seed_database()
    global admin_headers, lawyer_headers, staff_headers

    db = SessionLocal()
    try:
        # Create or update Admin test user
        admin_user = db.query(User).filter(User.email == "admin_test@casemate.ai").first()
        if not admin_user:
            admin_user = User(
                email="admin_test@casemate.ai",
                full_name="Alex Morgan",
                hashed_password=hash_password("AdminSecurePass123!"),
                role=UserRole.ADMIN.value,
                is_active=True,
            )
            db.add(admin_user)
            db.commit()
            db.refresh(admin_user)

        # Create or update Lawyer test user
        lawyer_user = db.query(User).filter(User.email == "lawyer_test@casemate.ai").first()
        if not lawyer_user:
            lawyer_user = User(
                email="lawyer_test@casemate.ai",
                full_name="Priya Shah",
                hashed_password=hash_password("LawyerSecurePass123!"),
                role=UserRole.LAWYER.value,
                is_active=True,
            )
            db.add(lawyer_user)
            db.commit()
            db.refresh(lawyer_user)

        # Create or update Staff test user
        staff_user = db.query(User).filter(User.email == "staff_test@casemate.ai").first()
        if not staff_user:
            staff_user = User(
                email="staff_test@casemate.ai",
                full_name="Jordan Lee",
                hashed_password=hash_password("StaffSecurePass123!"),
                role=UserRole.STAFF.value,
                is_active=True,
            )
            db.add(staff_user)
            db.commit()
            db.refresh(staff_user)

        # Generate tokens
        admin_token = create_access_token({"sub": str(admin_user.id), "role": admin_user.role, "email": admin_user.email})
        lawyer_token = create_access_token({"sub": str(lawyer_user.id), "role": lawyer_user.role, "email": lawyer_user.email})
        staff_token = create_access_token({"sub": str(staff_user.id), "role": staff_user.role, "email": staff_user.email})

        admin_headers = {"Authorization": f"Bearer {admin_token}"}
        lawyer_headers = {"Authorization": f"Bearer {lawyer_token}"}
        staff_headers = {"Authorization": f"Bearer {staff_token}"}
    finally:
        db.close()


def test_root_and_health():
    """Verify public service root and health check endpoints."""
    resp = client.get("/")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "online"
    assert data["documentation"] == "/docs"

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "healthy"


def test_docs_accessible():
    """Verify Swagger UI and OpenAPI documentation endpoints."""
    docs = client.get("/docs")
    assert docs.status_code == 200

    openapi = client.get("/openapi.json")
    assert openapi.status_code == 200
    assert "CaseMate AI API" in openapi.json()["info"]["title"]


def test_cors_preflight():
    """Verify CORS headers for allowed Vite origin on port 8443."""
    headers = {
        "Origin": "http://localhost:8443",
        "Access-Control-Request-Method": "POST",
    }
    resp = client.options("/api/cases", headers=headers)
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:8443"


def test_authentication_and_jwt_lifecycle():
    """Test user login, password hashing, invalid credentials, token verification, and session expiry."""
    # 1. Successful Login
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "admin_test@casemate.ai", "password": "AdminSecurePass123!"},
    )
    assert login_resp.status_code == 200
    data = login_resp.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "admin_test@casemate.ai"
    assert data["user"]["role"] == "Admin"

    # 2. Failed Login: Incorrect Password
    bad_pass_resp = client.post(
        "/api/auth/login",
        json={"email": "admin_test@casemate.ai", "password": "WrongPassword!"},
    )
    assert bad_pass_resp.status_code == 401
    assert "Invalid email or password" in bad_pass_resp.json()["detail"]

    # 3. Failed Login: Non-existent user
    bad_user_resp = client.post(
        "/api/auth/login",
        json={"email": "nonexistent@casemate.ai", "password": "AnyPassword123!"},
    )
    assert bad_user_resp.status_code == 401

    # 4. Authenticated profile endpoint GET /api/auth/me
    token = data["access_token"]
    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "admin_test@casemate.ai"

    # 5. Unauthorized request with no token
    unauth_resp = client.get("/api/auth/me")
    assert unauth_resp.status_code == 401

    # 6. Invalid token rejection
    fake_token_resp = client.get("/api/auth/me", headers={"Authorization": "Bearer fake.jwt.token"})
    assert fake_token_resp.status_code == 401

    # 7. Expired token rejection
    expired_token = create_access_token(
        {"sub": str(data["user"]["id"]), "role": "Admin"},
        expires_delta=timedelta(seconds=-10),
    )
    exp_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert exp_resp.status_code == 401
    assert "expired" in exp_resp.json()["detail"].lower()


def test_rbac_and_user_registration():
    """Test Role-Based Access Control: Admin registration, lawyer restrictions, staff limits."""
    import uuid
    random_email = f"associate_{uuid.uuid4().hex[:6]}@casemate.ai"

    # 1. Admin creates a new user
    new_user_payload = {
        "email": random_email,
        "full_name": "Marcus Vance",
        "password": "Password123!",
        "role": "Lawyer",
    }
    reg_resp = client.post("/api/auth/register", json=new_user_payload, headers=admin_headers)
    assert reg_resp.status_code == 201
    reg_data = reg_resp.json()
    assert reg_data["email"] == random_email
    assert reg_data["role"] == "Lawyer"

    # 2. Non-Admin (Lawyer) cannot register new users
    lawyer_reg_resp = client.post("/api/auth/register", json={
        "email": "hacked@casemate.ai",
        "full_name": "Hacker",
        "password": "Password123!",
        "role": "Admin",
    }, headers=lawyer_headers)
    assert lawyer_reg_resp.status_code == 403
    assert "Administrator privileges required" in lawyer_reg_resp.json()["detail"]

    # 3. Non-Admin (Staff) cannot register new users
    staff_reg_resp = client.post("/api/auth/register", json={
        "email": "hacked2@casemate.ai",
        "full_name": "Hacker 2",
        "password": "Password123!",
        "role": "Admin",
    }, headers=staff_headers)
    assert staff_reg_resp.status_code == 403

    # 4. Admin lists users
    list_users_resp = client.get("/api/auth/users", headers=admin_headers)
    assert list_users_resp.status_code == 200
    assert len(list_users_resp.json()) >= 3

    # 5. Non-Admin cannot list users
    assert client.get("/api/auth/users", headers=lawyer_headers).status_code == 403


def test_client_crud_and_search():
    """Test full Client lifecycle with authentication."""
    # 1. List clients
    resp = client.get("/api/clients", headers=lawyer_headers)
    assert resp.status_code == 200
    clients = resp.json()
    assert len(clients) >= 6

    # 2. Search clients
    search_resp = client.get("/api/clients?q=Meridian", headers=lawyer_headers)
    assert search_resp.status_code == 200
    results = search_resp.json()
    assert len(results) >= 1
    assert results[0]["name"] == "Meridian Labs"

    # 3. Get single client
    client_id = results[0]["id"]
    detail_resp = client.get(f"/api/clients/{client_id}", headers=lawyer_headers)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["name"] == "Meridian Labs"
    assert "cases" in detail
    assert len(detail["cases"]) >= 1

    # 4. Create new client
    new_client = {
        "name": "Beacon Renewable Energy Corp",
        "contact": "Rachel Thorne",
        "email": "rachel@beaconenergy.com",
        "phone": "+1 (415) 555-0922",
        "address": "500 Howard Street, San Francisco, CA",
        "status": "Active",
    }
    create_resp = client.post("/api/clients", json=new_client, headers=lawyer_headers)
    assert create_resp.status_code == 201
    created_id = create_resp.json()["id"]

    # 5. Update client
    update_resp = client.put(
        f"/api/clients/{created_id}",
        json={"phone": "+1 (415) 555-9999", "status": "Inactive"},
        headers=lawyer_headers,
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["phone"] == "+1 (415) 555-9999"

    # 6. Delete client
    del_resp = client.delete(f"/api/clients/{created_id}", headers=lawyer_headers)
    assert del_resp.status_code == 204
    assert client.get(f"/api/clients/{created_id}", headers=lawyer_headers).status_code == 404


def test_case_crud_and_filtering():
    """Test full Case lifecycle and multi-criteria filters with authentication."""
    # 1. List cases
    resp = client.get("/api/cases", headers=admin_headers)
    assert resp.status_code == 200
    cases = resp.json()
    assert len(cases) >= 8

    # 2. Filter by status
    active_cases = client.get("/api/cases?status=Active", headers=admin_headers).json()
    assert all(c["status"] == "Active" for c in active_cases)

    # 3. Get single case
    case_num = cases[0]["case_number"]
    detail_resp = client.get(f"/api/cases/{case_num}", headers=admin_headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["case_number"] == case_num

    # 4. Create case
    new_case_payload = {
        "case_number": "CM-2026-TEST-99",
        "title": "Quantum Systems Patent Infringement",
        "client_id": "CL-001",
        "case_type": "Intellectual Property",
        "court_name": "U.S. District Court, N.D. Cal.",
        "status": "Active",
        "priority": "High",
        "assigned_lawyer": "Alex Morgan",
        "filing_date": "2026-10-01",
        "next_hearing_date": "2026-12-15",
        "description": "Patent litigation concerning quantum cryptographic algorithms.",
    }
    create_resp = client.post("/api/cases", json=new_case_payload, headers=admin_headers)
    assert create_resp.status_code == 201
    created_case = create_resp.json()
    assert created_case["case_number"] == "CM-2026-TEST-99"

    # 5. Delete test case
    del_resp = client.delete(f"/api/cases/{created_case['id']}", headers=admin_headers)
    assert del_resp.status_code == 204
    assert client.get(f"/api/cases/{created_case['id']}", headers=admin_headers).status_code == 404


def test_task_crud_and_validation():
    """Test full Task lifecycle, relationships, and role authorizations."""
    # 1. List tasks
    resp = client.get("/api/tasks", headers=admin_headers)
    assert resp.status_code == 200
    tasks = resp.json()
    assert len(tasks) >= 5

    # 2. Create task
    new_task = {
        "title": "Review Settlement Agreement Clause 5",
        "case_id": "CM-2026-041",
        "priority": "High",
        "status": "In Progress",
        "due_date": "2026-11-20",
        "assigned_to": "Jordan Lee",
        "description": "Ensure indemnification cap matches master agreement.",
    }
    create_resp = client.post("/api/tasks", json=new_task, headers=admin_headers)
    assert create_resp.status_code == 201
    t_id = create_resp.json()["id"]

    # 3. Staff user (Jordan Lee) can view task assigned to them
    staff_task = client.get(f"/api/tasks/{t_id}", headers=staff_headers)
    assert staff_task.status_code == 200

    # 4. Delete task
    del_resp = client.delete(f"/api/tasks/{t_id}", headers=admin_headers)
    assert del_resp.status_code == 204


def test_document_management_and_security():
    """Test full document lifecycle with security checks and download permissions."""
    docs = client.get("/api/documents", headers=admin_headers).json()
    assert len(docs) >= 1
    doc_id = docs[0]["id"]

    # Download document with authentication
    dl_resp = client.get(f"/api/documents/{doc_id}/download", headers=admin_headers)
    assert dl_resp.status_code == 200

    # Unauthenticated download rejected
    unauth_dl = client.get(f"/api/documents/{doc_id}/download")
    assert unauth_dl.status_code == 401


def test_ai_assistant_and_rag():
    """Test AI assistant configuration status, RAG, and authenticated conversations."""
    # 1. Check AI configuration endpoint (Public)
    status_resp = client.get("/api/ai/config/status")
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert "configured" in status_data
    assert "provider" in status_data

    # 2. Process document with lawyer authentication
    docs = client.get("/api/documents", headers=lawyer_headers).json()
    assert len(docs) >= 1
    doc_id = docs[0]["id"]

    proc_resp = client.post(f"/api/ai/documents/{doc_id}/process", headers=lawyer_headers)
    assert proc_resp.status_code == 200
    assert proc_resp.json()["document_id"] == doc_id

    # 3. Authenticated chat endpoint
    chat_resp = client.post(
        "/api/ai/chat",
        json={"message": "What is the status of this matter?", "case_id": 1},
        headers=lawyer_headers,
    )
    assert chat_resp.status_code == 200
    chat_data = chat_resp.json()
    assert "conversation_id" in chat_data
    conv_id = chat_data["conversation_id"]

    # 4. Conversation listing and retrieval
    convs_resp = client.get("/api/ai/conversations", headers=lawyer_headers)
    assert convs_resp.status_code == 200
    assert any(c["id"] == conv_id for c in convs_resp.json())

    # 5. Clean up conversation
    del_resp = client.delete(f"/api/ai/conversations/{conv_id}", headers=lawyer_headers)
    assert del_resp.status_code == 204


def test_whatsapp_cloud_api_and_reminders():
    """Comprehensive security and reliability tests for WhatsApp Business integration."""
    import hmac
    import hashlib
    import json
    import uuid
    from datetime import datetime, timezone, timedelta
    from app.config import settings
    from app.models.case import Case
    from app.models.client import Client
    from app.models.whatsapp import (
        WhatsAppContact,
        WhatsAppMessage,
        ScheduledReminder,
        ReminderStatus,
        MessageStatus,
    )
    from app.services.whatsapp_service import whatsapp_client, PERMANENT_META_ERROR_CODES
    from app.services.reminder_scheduler import (
        process_due_reminders,
        reconcile_stale_processing,
        expire_stale_reminders,
    )

    # 1. Config endpoint & Placeholder rejection
    cfg_resp = client.get("/api/whatsapp/config", headers=lawyer_headers)
    assert cfg_resp.status_code == 200
    cfg_data = cfg_resp.json()
    assert "configured" in cfg_data
    assert "webhook_url" in cfg_data

    # 2. Webhook verification handshake (GET)
    verify_token = settings.WHATSAPP_VERIFY_TOKEN or "casemate_verify_token_dev"
    challenge = "test_challenge_code_12345"
    handshake_resp = client.get(
        f"/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token={verify_token}&hub.challenge={challenge}"
    )
    assert handshake_resp.status_code == 200
    assert handshake_resp.text == challenge

    bad_handshake = client.get(
        f"/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge={challenge}"
    )
    assert bad_handshake.status_code == 403

    # 3. Webhook Security & HMAC Verification
    uid = uuid.uuid4().hex[:8]
    event_wamid_1 = f"wamid.TEST_EVENT_{uid}"
    event_wamid_stop = f"wamid.TEST_OPT_OUT_{uid}"
    event_wamid_start = f"wamid.TEST_OPT_IN_{uid}"

    payload_dict = {
        "entry": [
            {
                "changes": [
                    {
                        "field": "messages",
                        "value": {
                            "contacts": [{"wa_id": "14155550182", "profile": {"name": "Dana Walsh"}}],
                            "messages": [
                                {
                                    "id": event_wamid_1,
                                    "from": "14155550182",
                                    "type": "text",
                                    "text": {"body": "Hello CaseMate AI from WhatsApp"},
                                }
                            ],
                        },
                    }
                ]
            }
        ]
    }
    raw_payload = json.dumps(payload_dict).encode("utf-8")

    # 3a. In dev: unsigned request without X-Mock-Webhook must be rejected
    orig_secret = settings.WHATSAPP_APP_SECRET
    settings.WHATSAPP_APP_SECRET = ""
    settings.WHATSAPP_ENABLED = False
    unsigned_resp = client.post(
        "/api/whatsapp/webhook",
        content=raw_payload,
        headers={"Content-Type": "application/json"},
    )
    assert unsigned_resp.status_code == 403
    assert "missing webhook signature" in unsigned_resp.json()["detail"].lower()

    # 3b. In dev: X-Mock-Webhook: true is accepted for mock testing
    mock_resp = client.post(
        "/api/whatsapp/webhook",
        content=raw_payload,
        headers={"Content-Type": "application/json", "X-Mock-Webhook": "true"},
    )
    assert mock_resp.status_code == 200

    # 3c. HMAC verification with configured secret
    test_secret = "test_hmac_secret_32bytes_value_sec"
    settings.WHATSAPP_APP_SECRET = test_secret
    bad_mac_headers = {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": "sha256=badbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadbadb",
    }
    bad_mac_resp = client.post("/api/whatsapp/webhook", content=raw_payload, headers=bad_mac_headers)
    assert bad_mac_resp.status_code == 403

    valid_mac = hmac.new(test_secret.encode("utf-8"), raw_payload, hashlib.sha256).hexdigest()
    good_mac_headers = {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": f"sha256={valid_mac}",
    }
    good_mac_resp = client.post("/api/whatsapp/webhook", content=raw_payload, headers=good_mac_headers)
    assert good_mac_resp.status_code == 200

    # 3d. Fail closed in production if secret is missing
    settings.WHATSAPP_APP_SECRET = ""
    orig_env = settings.ENVIRONMENT
    settings.ENVIRONMENT = "production"
    prod_no_secret = client.post("/api/whatsapp/webhook", content=raw_payload, headers={"Content-Type": "application/json"})
    assert prod_no_secret.status_code == 503
    assert "webhook secret is not configured" in prod_no_secret.json()["detail"].lower()
    settings.ENVIRONMENT = orig_env
    settings.WHATSAPP_APP_SECRET = orig_secret

    # 4. Staff Conversation Authorization & Unlinked Contact Privacy
    db = SessionLocal()
    dana_contact = db.query(WhatsAppContact).filter(WhatsAppContact.phone_number == "14155550182").first()
    assert dana_contact is not None
    dana_contact_id = dana_contact.id

    # Create an unlinked contact (client_id is None)
    unlinked_contact = db.query(WhatsAppContact).filter(WhatsAppContact.phone_number == "19999999999").first()
    if not unlinked_contact:
        unlinked_contact = WhatsAppContact(
            phone_number="19999999999",
            display_name="Unknown Caller",
            client_id=None,
            opt_in_status=True,
            opt_in_source="Direct Inbound",
            opt_in_timestamp=datetime.now(timezone.utc),
            last_incoming_at=datetime.now(timezone.utc),
        )
        db.add(unlinked_contact)
        db.commit()
        db.refresh(unlinked_contact)
    unlinked_contact_id = unlinked_contact.id
    db.close()

    # Staff user CANNOT access unlinked contact messages
    staff_unlinked = client.get(
        f"/api/whatsapp/conversations/{unlinked_contact_id}/messages",
        headers=staff_headers,
    )
    assert staff_unlinked.status_code == 403
    assert "access denied" in staff_unlinked.json()["detail"].lower()

    # Staff user CANNOT read Dana Walsh's messages (no task on Dana Walsh's matter)
    staff_dana = client.get(
        f"/api/whatsapp/conversations/{dana_contact_id}/messages",
        headers=staff_headers,
    )
    assert staff_dana.status_code == 403
    assert "access denied" in staff_dana.json()["detail"].lower()

    # Staff conversations listing does NOT include unlinked or unauthorized contacts
    staff_convs = client.get("/api/whatsapp/conversations", headers=staff_headers).json()
    assert all(c["id"] != unlinked_contact_id for c in staff_convs)
    assert all(c["id"] != dana_contact_id for c in staff_convs)

    # Admin CAN access conversations and messages
    admin_dana = client.get(
        f"/api/whatsapp/conversations/{dana_contact_id}/messages",
        headers=admin_headers,
    )
    assert admin_dana.status_code == 200

    # 5. Feature Gate & Case-Level Authorization
    settings.WHATSAPP_ENABLED = False
    gate_send = client.post(
        "/api/whatsapp/messages/send",
        json={"contact_id": dana_contact_id, "content": "Hello", "message_type": "text"},
        headers=lawyer_headers,
    )
    assert gate_send.status_code == 403
    assert "disabled" in gate_send.json()["detail"].lower()

    # Enable for authorized operations
    settings.WHATSAPP_ENABLED = True

    # Priya Shah is assigned to CM-2026-038 (CL-002: Apex Retail Group, Marcus Bell)
    # Alex Morgan is assigned to CM-2026-041 (CL-001: Meridian Labs, Dana Walsh)
    db = SessionLocal()
    alex_case = db.query(Case).filter(Case.case_number == "CM-2026-041").first()
    priya_case = db.query(Case).filter(Case.case_number == "CM-2026-038").first()
    alex_case_id = alex_case.id
    alex_case_client_id = alex_case.client_id
    priya_case_id = priya_case.id
    priya_case_client_id = priya_case.client_id
    db.close()

    # Priya Shah attempting to send message on Alex Morgan's case -> 403 Forbidden!
    unauth_case_send = client.post(
        "/api/whatsapp/messages/send",
        json={"contact_id": dana_contact_id, "case_id": alex_case_id, "content": "Hi", "message_type": "text"},
        headers=lawyer_headers,
    )
    assert unauth_case_send.status_code == 403
    assert "not authorized to send messages for this case" in unauth_case_send.json()["detail"].lower()

    # Priya Shah attempting to create reminder on Alex Morgan's case -> 403 Forbidden!
    unauth_case_rem = client.post(
        "/api/whatsapp/reminders",
        json={
            "case_id": alex_case_id,
            "client_id": alex_case_client_id,
            "reminder_type": "Upcoming hearing",
            "scheduled_for": datetime.now(timezone.utc).isoformat(),
            "message_text": "Unauthorized reminder attempt.",
        },
        headers=lawyer_headers,
    )
    assert unauth_case_rem.status_code == 403
    assert "not authorized to schedule reminders for this case" in unauth_case_rem.json()["detail"].lower()

    # Priya Shah creates reminder for HER OWN assigned case (CM-2026-038) -> 201 Created!
    auth_rem_resp = client.post(
        "/api/whatsapp/reminders",
        json={
            "case_id": priya_case_id,
            "client_id": priya_case_client_id,
            "reminder_type": "Upcoming hearing",
            "scheduled_for": datetime.now(timezone.utc).isoformat(),
            "message_text": "Court hearing reminder for Priya Shah matter.",
            "template_key": "hearing",
        },
        headers=lawyer_headers,
    )
    assert auth_rem_resp.status_code == 201
    priya_rem_id = auth_rem_resp.json()["id"]

    # 6. Mock Mode Safety (Status is Simulated, NOT Sent)
    send_now_resp = client.post(f"/api/whatsapp/reminders/{priya_rem_id}/send-now", headers=lawyer_headers)
    assert send_now_resp.status_code == 200
    assert send_now_resp.json()["status"] == "Simulated"  # Never masquerades as real 'Sent' delivery

    # 7. Production Cannot Enter Mock Mode
    settings.ENVIRONMENT = "production"
    prod_mock_attempt = whatsapp_client.send_text_message("14155550182", "Test prod")
    assert prod_mock_attempt["success"] is False
    assert prod_mock_attempt["is_permanent"] is True
    assert "production" in prod_mock_attempt["message"].lower()
    settings.ENVIRONMENT = "development"

    # 8. Webhook Status Progression (Read never regresses to Delivered or Sent)
    db = SessionLocal()
    prog_wamid = f"wamid.PROG_{uuid.uuid4().hex[:8]}"
    prog_msg = WhatsAppMessage(
        wamid=prog_wamid,
        contact_id=dana_contact_id,
        direction="outbound",
        message_type="text",
        content="Testing status progression",
        status="read",
        timestamp=datetime.now(timezone.utc),
        delivered_at=datetime.now(timezone.utc),
        read_at=datetime.now(timezone.utc),
    )
    db.add(prog_msg)
    db.commit()
    db.close()

    # Deliver delayed "delivered" event for this message
    deliv_payload = {
        "entry": [
            {
                "changes": [
                    {
                        "field": "messages",
                        "value": {
                            "statuses": [
                                {
                                    "id": prog_wamid,
                                    "status": "delivered",
                                    "timestamp": str(int(datetime.now(timezone.utc).timestamp())),
                                    "recipient_id": "14155550182",
                                }
                            ]
                        },
                    }
                ]
            }
        ]
    }
    raw_deliv = json.dumps(deliv_payload).encode("utf-8")
    client.post(
        "/api/whatsapp/webhook",
        content=raw_deliv,
        headers={"Content-Type": "application/json", "X-Mock-Webhook": "true"},
    )

    db = SessionLocal()
    re_prog_msg = db.query(WhatsAppMessage).filter(WhatsAppMessage.wamid == prog_wamid).first()
    assert re_prog_msg.status == "read"  # Status must NOT regress to 'delivered'!
    db.close()

    # 9. Scheduler Atomic Concurrency, Staleness Expiration & Reconciliation
    db = SessionLocal()
    # 9a. Test stale reminder expiration (> 24h old)
    stale_rem = ScheduledReminder(
        case_id=priya_case_id,
        client_id=priya_case_client_id,
        reminder_type="Overdue reminder",
        scheduled_for=datetime.now(timezone.utc) - timedelta(hours=48),
        channel="WhatsApp",
        status=ReminderStatus.SCHEDULED.value,
        message_text="This reminder is 2 days overdue.",
    )
    # 9b. Test stuck processing record lease reconciliation
    stuck_rem = ScheduledReminder(
        case_id=priya_case_id,
        client_id=priya_case_client_id,
        reminder_type="Stuck reminder",
        scheduled_for=datetime.now(timezone.utc) - timedelta(minutes=10),
        channel="WhatsApp",
        status=ReminderStatus.PROCESSING.value,
        claimed_at=datetime.now(timezone.utc) - timedelta(minutes=10),
        worker_id="crashed_worker_123",
        message_text="Worker died before finishing.",
    )
    db.add(stale_rem)
    db.add(stuck_rem)
    db.commit()

    # Run scheduler reconciliation and expiration
    expire_count = expire_stale_reminders(db)
    assert expire_count >= 1
    reconciled_count = reconcile_stale_processing(db, lease_minutes=5)
    assert reconciled_count >= 1

    db.refresh(stale_rem)
    db.refresh(stuck_rem)
    assert stale_rem.status == ReminderStatus.EXPIRED.value
    assert stuck_rem.status == ReminderStatus.NEEDS_RECONCILIATION.value

    # 9c. Concurrency test: Atomic claim ensures two workers cannot claim the same reminder
    due_rem = ScheduledReminder(
        case_id=priya_case.id,
        client_id=priya_case.client_id,
        reminder_type="Upcoming hearing",
        scheduled_for=datetime.now(timezone.utc) - timedelta(seconds=10),
        channel="WhatsApp",
        status=ReminderStatus.SCHEDULED.value,
        message_text="Single worker claim test.",
    )
    db.add(due_rem)
    db.commit()
    db.refresh(due_rem)

    # Worker 1 runs and claims the due reminder
    dispatched = process_due_reminders(db)
    assert dispatched >= 1

    # Worker 2 runs immediately after; must find 0 due reminders to claim
    duplicate_dispatched = process_due_reminders(db)
    assert duplicate_dispatched == 0
    db.close()

    # 10. Clean up test reminder
    del_rem = client.delete(f"/api/whatsapp/reminders/{priya_rem_id}", headers=lawyer_headers)
    assert del_rem.status_code == 204


if __name__ == "__main__":
    setup_module()
    test_root_and_health()
    test_docs_accessible()
    test_cors_preflight()
    test_authentication_and_jwt_lifecycle()
    test_rbac_and_user_registration()
    test_client_crud_and_search()
    test_case_crud_and_filtering()
    test_task_crud_and_validation()
    test_document_management_and_security()
    test_ai_assistant_and_rag()
    test_whatsapp_cloud_api_and_reminders()
    print("\n[+] ALL TESTS PASSED SUCCESSFULLY!")
