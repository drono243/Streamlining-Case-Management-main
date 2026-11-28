import json
from contextlib import asynccontextmanager
from datetime import date, timedelta
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import create_access_token
from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models.case import Case
from app.models.client import Client
from app.models.court_order_analysis import CourtOrderAnalysisRecord
from app.models.document import Document
from app.models.user import User, UserRole
from app.services import court_order_reader, document_processor


@pytest.fixture
def test_context(tmp_path, monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    test_sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir()
    monkeypatch.setattr(settings, "UPLOAD_DIR", upload_dir)
    monkeypatch.setattr(settings, "AI_PROVIDER", "mock")

    @asynccontextmanager
    async def test_lifespan(_app):
        yield

    original_lifespan = app.router.lifespan_context
    app.router.lifespan_context = test_lifespan

    def override_get_db():
        db = test_sessions()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with test_sessions() as db:
        db.add(Client(id="CL-ORDER-TEST", name="Court Order Test Client"))
        user_records = {}
        for role, name in (
            (UserRole.LAWYER.value, "Test Lawyer"),
            (UserRole.ADMIN.value, "Test Admin"),
            (UserRole.STAFF.value, "Test Staff"),
        ):
            user = User(
                email=f"{role.lower()}-{uuid4().hex}@example.test",
                full_name=name,
                hashed_password="not-used-in-tests",
                role=role,
                is_active=True,
            )
            db.add(user)
            user_records[role] = user

        first_case = Case(
            case_number="TEST-ORDER-1",
            title="First test matter",
            client_id="CL-ORDER-TEST",
            court_name="Existing Court One",
            next_hearing_date="2030-01-01",
            assigned_lawyer="Test Lawyer",
        )
        second_case = Case(
            case_number="TEST-ORDER-2",
            title="Second test matter",
            client_id="CL-ORDER-TEST",
            court_name="Existing Court Two",
            next_hearing_date="2031-02-02",
            assigned_lawyer="Test Lawyer",
        )
        db.add_all([first_case, second_case])
        db.commit()
        case_ids = (first_case.id, second_case.id)

        headers = {}
        for role, user in user_records.items():
            token = create_access_token(
                {"sub": str(user.id), "role": user.role, "email": user.email}
            )
            headers[role] = {"Authorization": f"Bearer {token}"}

    try:
        with TestClient(app) as client:
            yield {
                "client": client,
                "sessions": test_sessions,
                "headers": headers,
                "case_ids": case_ids,
                "upload_dir": upload_dir,
            }
    finally:
        app.dependency_overrides.clear()
        app.router.lifespan_context = original_lifespan
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def create_text_pdf(text: str | None = "IN THE HIGH COURT OF DELHI") -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    if text is not None:
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
                NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
            }
        )
        resources = DictionaryObject(
            {
                NameObject("/Font"): DictionaryObject(
                    {NameObject("/F1"): writer._add_object(font)}
                )
            }
        )
        page[NameObject("/Resources")] = resources
        content = DecodedStreamObject()
        content.set_data(
            f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("latin-1")
        )
        page[NameObject("/Contents")] = writer._add_object(content)

    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def save_document(test_context, pdf_bytes: bytes, filename: str = "court-order.pdf") -> int:
    stored_name = f"{uuid4().hex}.pdf"
    file_path = test_context["upload_dir"] / stored_name
    file_path.write_bytes(pdf_bytes)
    with test_context["sessions"]() as db:
        document = Document(
            filename=stored_name,
            original_filename=filename,
            file_path=str(file_path),
            content_type="application/pdf",
            file_size=len(pdf_bytes),
            document_type="Court order",
        )
        db.add(document)
        db.commit()
        return document.id


def ai_finding(value=None, status="not_found", page_numbers=None, verified=False):
    return {
        "value": value,
        "status": status,
        "page_numbers": page_numbers or [],
        "verified": verified,
    }


def valid_analysis():
    return {
        "case_number": ai_finding(),
        "court_name": ai_finding(),
        "court_location": ai_finding(),
        "petitioner_name": ai_finding(),
        "respondent_name": ai_finding(),
        "judge_name": ai_finding(),
        "order_date": ai_finding(),
        "next_hearing_date": ai_finding(),
        "hearing_purpose": ai_finding(),
        "important_instructions": [],
        "lawyer_action_items": [],
        "warnings": [],
    }


def test_pdf_text_extraction_and_structured_ai_fields(tmp_path, monkeypatch):
    pdf_path = tmp_path / "order.pdf"
    pdf_path.write_bytes(create_text_pdf("Case No. ABC-123"))
    pages = document_processor.extract_pdf_text(str(pdf_path))
    assert pages == [{"page": 1, "text": "Case No. ABC-123"}]

    expected = valid_analysis()
    expected["case_number"] = ai_finding("ABC-123", "found", [1])
    expected["order_date"] = ai_finding("2026-10-01", "found", [1])
    monkeypatch.setattr(
        court_order_reader,
        "get_ai_completion",
        lambda messages, temperature=0.3: json.dumps(expected),
    )

    result = court_order_reader.analyze_court_order(pages, page_count=1)
    assert result.case_number.value == "ABC-123"
    assert result.case_number.page_numbers == [1]
    assert result.order_date.value == "2026-10-01"
    assert result.next_hearing_date.value is None


def test_invalid_ai_json_is_rejected(monkeypatch):
    monkeypatch.setattr(
        court_order_reader,
        "get_ai_completion",
        lambda messages, temperature=0.3: "This is not JSON",
    )
    with pytest.raises(court_order_reader.InvalidCourtOrderAIResponse):
        court_order_reader.analyze_court_order(
            [{"page": 1, "text": "Order text"}],
            page_count=1,
        )


def test_invalid_ai_schema_and_out_of_range_citations_are_rejected(monkeypatch):
    monkeypatch.setattr(
        court_order_reader,
        "get_ai_completion",
        lambda messages, temperature=0.3: json.dumps({"case_number": "invented"}),
    )
    with pytest.raises(court_order_reader.InvalidCourtOrderAIResponse):
        court_order_reader.analyze_court_order(
            [{"page": 1, "text": "Order text"}],
            page_count=1,
        )

    invalid_citation = valid_analysis()
    invalid_citation["case_number"] = ai_finding("ABC-123", "found", [2])
    monkeypatch.setattr(
        court_order_reader,
        "get_ai_completion",
        lambda messages, temperature=0.3: json.dumps(invalid_citation),
    )
    with pytest.raises(court_order_reader.InvalidCourtOrderAIResponse):
        court_order_reader.analyze_court_order(
            [{"page": 1, "text": "Order text"}],
            page_count=1,
        )


def test_mock_provider_analyzes_uploaded_text_without_fabricating_facts(test_context):
    uploaded = test_context["client"].post(
        "/api/documents/upload",
        files={
            "file": (
                "court-order.pdf",
                create_text_pdf("Order text without a hearing date"),
                "application/pdf",
            )
        },
        data={"document_type": "Court order"},
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert uploaded.status_code == 201
    document_id = uploaded.json()["id"]
    stored_pdfs = test_context["client"].get(
        "/api/documents?file_type=pdf&limit=500",
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert stored_pdfs.status_code == 200
    assert any(item["id"] == document_id for item in stored_pdfs.json())

    response = test_context["client"].post(
        "/api/ai/court-orders/analyze",
        json={"document_id": document_id, "case_id": test_context["case_ids"][0]},
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert response.status_code == 200
    data = response.json()
    assert data["is_mock"] is True
    assert data["analysis"]["case_number"]["value"] is None
    assert data["analysis"]["next_hearing_date"]["status"] == "not_found"

    with test_context["sessions"]() as db:
        document = db.query(Document).filter(Document.id == document_id).one()
        case = db.query(Case).filter(Case.id == test_context["case_ids"][0]).one()
        assert document.case_id is None
        assert case.next_hearing_date == "2030-01-01"
        assert db.query(CourtOrderAnalysisRecord).count() == 0

    approved = test_context["client"].post(
        f"/api/ai/court-orders/{document_id}/approve",
        json={
            "case_id": test_context["case_ids"][0],
            "analysis": data["analysis"],
            "lawyer_confirmed": True,
            "confirm_next_hearing_date": False,
        },
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert approved.status_code == 200
    assert approved.json()["next_hearing_date_updated"] is False

    with test_context["sessions"]() as db:
        document = db.query(Document).filter(Document.id == document_id).one()
        case = db.query(Case).filter(Case.id == test_context["case_ids"][0]).one()
        saved = db.query(CourtOrderAnalysisRecord).filter(
            CourtOrderAnalysisRecord.document_id == document_id
        ).one()
        assert document.case_id == case.id
        assert case.next_hearing_date == "2030-01-01"
        assert json.loads(saved.analysis_json)["warnings"] == []


def test_scanned_pdf_reports_ocr_required(test_context):
    document_id = save_document(test_context, create_text_pdf(text=None))
    response = test_context["client"].post(
        "/api/ai/court-orders/analyze",
        json={"document_id": document_id, "case_id": test_context["case_ids"][0]},
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "ocr_required"


def test_upload_rejects_unsupported_and_invalid_pdf_files(test_context):
    client = test_context["client"]
    headers = test_context["headers"][UserRole.LAWYER.value]

    unsupported = client.post(
        "/api/documents/upload",
        files={"file": ("order.txt", b"not a PDF", "text/plain")},
        headers=headers,
    )
    assert unsupported.status_code == 400

    invalid_pdf = client.post(
        "/api/documents/upload",
        files={"file": ("order.pdf", b"not a PDF", "application/pdf")},
        headers=headers,
    )
    assert invalid_pdf.status_code == 400


def test_lawyer_approval_updates_only_selected_case_and_verified_fields(test_context):
    document_id = save_document(test_context, create_text_pdf())
    first_case_id, selected_case_id = test_context["case_ids"]
    analysis = valid_analysis()
    analysis["case_number"] = ai_finding("COURT-CASE-77", "found", [1], verified=True)
    analysis["court_name"] = ai_finding("Unverified Court", "found", [1])
    analysis["lawyer_action_items"] = [
        ai_finding("File a reply", "found", [1]),
        ai_finding("Review costs", "found", [1], verified=True),
    ]
    next_date = (date.today() + timedelta(days=14)).isoformat()

    response = test_context["client"].post(
        f"/api/ai/court-orders/{document_id}/approve",
        json={
            "case_id": selected_case_id,
            "analysis": analysis,
            "lawyer_confirmed": True,
            "confirm_next_hearing_date": True,
            "verified_next_hearing_date": next_date,
        },
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert response.status_code == 200
    assert response.json()["next_hearing_date_updated"] is True

    with test_context["sessions"]() as db:
        first_case = db.query(Case).filter(Case.id == first_case_id).one()
        selected_case = db.query(Case).filter(Case.id == selected_case_id).one()
        document = db.query(Document).filter(Document.id == document_id).one()
        saved = db.query(CourtOrderAnalysisRecord).filter(
            CourtOrderAnalysisRecord.document_id == document_id
        ).one()
        saved_analysis = json.loads(saved.analysis_json)

        assert first_case.next_hearing_date == "2030-01-01"
        assert selected_case.next_hearing_date == next_date
        assert selected_case.case_number == "TEST-ORDER-2"
        assert selected_case.court_name == "Existing Court Two"
        assert document.case_id == selected_case_id
        assert document.client_id == "CL-ORDER-TEST"
        assert saved.case_id == selected_case_id
        assert saved_analysis["case_number"]["value"] == "COURT-CASE-77"
        assert saved_analysis["court_name"]["value"] is None
        assert saved_analysis["lawyer_action_items"] == [
            ai_finding("Review costs", "found", [1], verified=True)
        ]


def test_approval_requires_lawyer_confirmation_and_explicit_hearing_update(test_context):
    document_id = save_document(test_context, create_text_pdf())
    case_id = test_context["case_ids"][0]
    analysis = valid_analysis()
    analysis["next_hearing_date"] = ai_finding("2099-01-01", "found", [1], verified=True)

    unconfirmed = test_context["client"].post(
        f"/api/ai/court-orders/{document_id}/approve",
        json={
            "case_id": case_id,
            "analysis": analysis,
            "lawyer_confirmed": False,
        },
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert unconfirmed.status_code == 400

    approved_without_case_update = test_context["client"].post(
        f"/api/ai/court-orders/{document_id}/approve",
        json={
            "case_id": case_id,
            "analysis": analysis,
            "lawyer_confirmed": True,
            "confirm_next_hearing_date": False,
        },
        headers=test_context["headers"][UserRole.LAWYER.value],
    )
    assert approved_without_case_update.status_code == 200
    assert approved_without_case_update.json()["next_hearing_date_updated"] is False

    with test_context["sessions"]() as db:
        case = db.query(Case).filter(Case.id == case_id).one()
        saved = db.query(CourtOrderAnalysisRecord).filter(
            CourtOrderAnalysisRecord.document_id == document_id
        ).one()
        saved_analysis = json.loads(saved.analysis_json)
        assert case.next_hearing_date == "2030-01-01"
        assert saved_analysis["next_hearing_date"]["value"] == "2099-01-01"


def test_staff_cannot_analyze_or_approve_court_orders(test_context):
    document_id = save_document(test_context, create_text_pdf())
    staff_headers = test_context["headers"][UserRole.STAFF.value]
    case_id = test_context["case_ids"][0]

    analyze_response = test_context["client"].post(
        "/api/ai/court-orders/analyze",
        json={"document_id": document_id, "case_id": case_id},
        headers=staff_headers,
    )
    approve_response = test_context["client"].post(
        f"/api/ai/court-orders/{document_id}/approve",
        json={
            "case_id": case_id,
            "analysis": valid_analysis(),
            "lawyer_confirmed": True,
        },
        headers=staff_headers,
    )
    assert analyze_response.status_code == 403
    assert approve_response.status_code == 403
