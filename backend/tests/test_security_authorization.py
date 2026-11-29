import asyncio

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models
from app.auth import check_case_access
from app.config import _resolve_jwt_secret_key
from app.database import Base
from app.models.case import Case
from app.models.client import Client
from app.models.conversation import Conversation
from app.models.document import Document
from app.models.task import Task
from app.models.user import User, UserRole
from app.routers.ai import (
    chat,
    delete_conversation,
    get_conversation,
    list_conversations,
)
from app.routers.cases import delete_case, update_case
from app.routers.clients import delete_client, update_client
from app.routers.documents import delete_document
from app.routers.tasks import create_task, delete_task, update_task
from app.schemas.ai import ChatRequest
from app.schemas.case import CaseUpdate
from app.schemas.client import ClientUpdate
from app.schemas.task import TaskCreate, TaskUpdate


@pytest.fixture
def security_db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()

    client = Client(id="CL-SEC", name="Security Test Client")
    assigned_lawyer = User(
        email="assigned@example.test",
        full_name="Alex Morgan",
        hashed_password="not-used",
        role=UserRole.LAWYER.value,
        is_active=True,
    )
    other_lawyer = User(
        email="other@example.test",
        full_name="Priya Shah",
        hashed_password="not-used",
        role=UserRole.LAWYER.value,
        is_active=True,
    )
    admin = User(
        email="admin@example.test",
        full_name="Firm Admin",
        hashed_password="not-used",
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    session.add_all([client, assigned_lawyer, other_lawyer, admin])
    session.flush()

    case = Case(
        case_number="SEC-001",
        title="Restricted Matter",
        client_id=client.id,
        assigned_lawyer=assigned_lawyer.full_name,
    )
    session.add(case)
    session.flush()
    task = Task(
        title="Restricted task",
        assigned_to=assigned_lawyer.full_name,
        case_id=case.id,
        client_id=client.id,
    )
    document = Document(
        filename="security-test.pdf",
        original_filename="security-test.pdf",
        file_path="missing-test-file.pdf",
        content_type="application/pdf",
        file_size=1,
        case_id=case.id,
        client_id=client.id,
    )
    conversation = Conversation(
        title="Restricted conversation",
        case_id=case.id,
        user_id=assigned_lawyer.id,
    )
    owned_conversation = Conversation(
        title="Private conversation",
        user_id=other_lawyer.id,
    )
    legacy_conversation = Conversation(title="Unowned legacy conversation")
    session.add_all([task, document, conversation, owned_conversation, legacy_conversation])
    session.commit()

    yield {
        "session": session,
        "client": client,
        "case": case,
        "task": task,
        "document": document,
        "conversation": conversation,
        "owned_conversation": owned_conversation,
        "legacy_conversation": legacy_conversation,
        "assigned_lawyer": assigned_lawyer,
        "other_lawyer": other_lawyer,
        "admin": admin,
    }

    session.close()
    engine.dispose()


def assert_forbidden(action):
    with pytest.raises(HTTPException) as exc_info:
        action()
    assert exc_info.value.status_code == 403


def test_unassigned_lawyer_cannot_update_or_delete_case(security_db):
    session = security_db["session"]
    case = security_db["case"]
    lawyer = security_db["other_lawyer"]

    assert_forbidden(
        lambda: update_case(
            str(case.id), CaseUpdate(title="Tampered"), current_user=lawyer, db=session
        )
    )
    assert_forbidden(lambda: delete_case(str(case.id), current_user=lawyer, db=session))
    assert session.query(Case).filter(Case.id == case.id).one().title == "Restricted Matter"


def test_lawyer_can_update_assigned_case(security_db):
    session = security_db["session"]
    case = security_db["case"]
    lawyer = security_db["assigned_lawyer"]

    updated = update_case(
        str(case.id), CaseUpdate(title="Updated by assigned lawyer"),
        current_user=lawyer, db=session,
    )

    assert updated.title == "Updated by assigned lawyer"


def test_lawyer_cannot_mutate_client_for_unassigned_matters(security_db):
    session = security_db["session"]
    client = security_db["client"]
    lawyer = security_db["other_lawyer"]

    assert_forbidden(
        lambda: update_client(
            client.id, ClientUpdate(name="Tampered"),
            current_user=lawyer, db=session,
        )
    )
    assert_forbidden(lambda: delete_client(client.id, current_user=lawyer, db=session))
    assert session.query(Client).filter(Client.id == client.id).one().name == "Security Test Client"


def test_lawyer_cannot_update_or_delete_task_for_unassigned_case(security_db):
    session = security_db["session"]
    task = security_db["task"]
    lawyer = security_db["other_lawyer"]

    assert_forbidden(
        lambda: create_task(
            TaskCreate(title="Unauthorized task", case_id=task.case_id),
            current_user=lawyer,
            db=session,
        )
    )
    assert_forbidden(
        lambda: update_task(
            task.id, TaskUpdate(title="Tampered"),
            current_user=lawyer, db=session,
        )
    )
    assert_forbidden(lambda: delete_task(task.id, current_user=lawyer, db=session))
    assert session.query(Task).filter(Task.id == task.id).one().title == "Restricted task"


def test_lawyer_cannot_delete_document_for_unassigned_case(security_db):
    session = security_db["session"]
    document = security_db["document"]

    assert_forbidden(
        lambda: delete_document(
            document.id, current_user=security_db["other_lawyer"], db=session
        )
    )
    assert session.query(Document).filter(Document.id == document.id).one()


def test_conversations_are_scoped_by_case_access_or_owner(security_db):
    session = security_db["session"]
    lawyer = security_db["other_lawyer"]
    restricted = security_db["conversation"]
    owned = security_db["owned_conversation"]
    legacy = security_db["legacy_conversation"]

    visible = list_conversations(current_user=lawyer, db=session)
    assert [item.id for item in visible] == [owned.id]
    assert_forbidden(
        lambda: chat(
            ChatRequest(message="append", conversation_id=restricted.id),
            current_user=lawyer,
            db=session,
        )
    )
    assert_forbidden(
        lambda: get_conversation(
            restricted.id, current_user=lawyer, db=session
        )
    )
    assert_forbidden(
        lambda: get_conversation(
            legacy.id, current_user=lawyer, db=session
        )
    )
    assert_forbidden(
        lambda: delete_conversation(
            restricted.id, current_user=lawyer, db=session
        )
    )
    assert session.query(Conversation).filter(Conversation.id == restricted.id).one()


def test_case_conversation_access_follows_current_case_assignment(security_db):
    case = security_db["case"]
    conversation = security_db["conversation"]
    lawyer = security_db["assigned_lawyer"]

    assert check_case_access(case, lawyer, security_db["session"])

    case.assigned_lawyer = "Another Lawyer"
    assert_forbidden(
        lambda: delete_conversation(
            conversation.id,
            current_user=lawyer,
            db=security_db["session"],
        )
    )


def test_jwt_secret_is_ephemeral_in_development_and_required_in_production():
    first = _resolve_jwt_secret_key("development", "")
    second = _resolve_jwt_secret_key("development", "")
    assert first != second
    assert len(first) >= 32

    with pytest.raises(RuntimeError):
        _resolve_jwt_secret_key("production", "")
    with pytest.raises(RuntimeError):
        _resolve_jwt_secret_key("production", "short")
    with pytest.raises(RuntimeError):
        _resolve_jwt_secret_key("production", "replace-this-with-a-real-key-xxxxxxxx")
    assert _resolve_jwt_secret_key("production", "x" * 48) == "x" * 48


def test_startup_requires_explicit_admin_bootstrap_password(monkeypatch, tmp_path):
    from app import database, main
    from app.config import settings

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    with test_engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE conversations ("
            "id INTEGER PRIMARY KEY, title VARCHAR(300) NOT NULL, case_id INTEGER, "
            "created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)"
        )
    monkeypatch.setattr(main, "engine", test_engine)
    monkeypatch.setattr(database, "SessionLocal", sessionmaker(bind=test_engine))
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path / "uploads")
    monkeypatch.setattr(settings, "ADMIN_BOOTSTRAP_PASSWORD", "")

    async def run_lifespan():
        async with main.lifespan(main.app):
            pass

    with pytest.raises(RuntimeError, match="ADMIN_BOOTSTRAP_PASSWORD"):
        asyncio.run(run_lifespan())

    with test_engine.connect() as connection:
        columns = {
            row[1]
            for row in connection.exec_driver_sql("PRAGMA table_info(conversations)")
        }
        indexes = {
            row[1]
            for row in connection.exec_driver_sql("PRAGMA index_list(conversations)")
        }
    assert "user_id" in columns
    assert "ix_conversations_user_id" in indexes
    test_engine.dispose()
