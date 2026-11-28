import io
import uuid
import zipfile
from datetime import datetime, timedelta
from app.config import settings
from app.database import SessionLocal, engine, Base
from app.models.client import Client
from app.models.case import Case
from app.models.task import Task
from app.models.document import Document


def relative_date(days: int) -> str:
    """Computes ISO date string relative to current date (matching demoData.ts)."""
    target = datetime.now() + timedelta(days=days)
    return target.strftime("%Y-%m-%d")


SEED_CLIENTS = [
    {
        "id": "CL-001",
        "name": "Meridian Labs",
        "contact": "Dana Walsh",
        "email": "dana@meridianlabs.com",
        "phone": "+1 (415) 555-0182",
        "address": "410 Mission Street, San Francisco, CA",
        "status": "Active",
    },
    {
        "id": "CL-002",
        "name": "Apex Retail Group",
        "contact": "Marcus Bell",
        "email": "marcus@apexretail.com",
        "phone": "+1 (312) 555-0147",
        "address": "225 W Wacker Drive, Chicago, IL",
        "status": "Active",
    },
    {
        "id": "CL-003",
        "name": "Elena Chen",
        "contact": "Elena Chen",
        "email": "elena.chen@example.com",
        "phone": "+1 (646) 555-0109",
        "address": "82 Franklin Street, New York, NY",
        "status": "Active",
    },
    {
        "id": "CL-004",
        "name": "Harbor Point LLC",
        "contact": "Sofia Torres",
        "email": "sofia@harborpoint.com",
        "phone": "+1 (617) 555-0164",
        "address": "17 Harbor Way, Boston, MA",
        "status": "Active",
    },
    {
        "id": "CL-005",
        "name": "Orion Foods",
        "contact": "Theo Martin",
        "email": "theo@orionfoods.com",
        "phone": "+1 (206) 555-0193",
        "address": "903 Pine Street, Seattle, WA",
        "status": "Active",
    },
    {
        "id": "CL-006",
        "name": "James Parker",
        "contact": "James Parker",
        "email": "j.parker@example.com",
        "phone": "+1 (202) 555-0138",
        "address": "1440 K Street NW, Washington, DC",
        "status": "Inactive",
    },
]


def get_seed_cases() -> list[dict]:
    return [
        {
            "case_number": "CM-2026-041",
            "title": "Meridian Labs v. Northstar",
            "client_id": "CL-001",
            "case_type": "Litigation",
            "status": "Active",
            "priority": "High",
            "assigned_lawyer": "Alex Morgan",
            "court_name": "San Francisco Superior Court",
            "filing_date": relative_date(-46),
            "next_hearing_date": relative_date(4),
            "description": "Commercial dispute concerning software licensing obligations and alleged breach of contract.",
        },
        {
            "case_number": "CM-2026-038",
            "title": "Apex Retail Acquisition",
            "client_id": "CL-002",
            "case_type": "Corporate",
            "status": "Active",
            "priority": "High",
            "assigned_lawyer": "Priya Shah",
            "court_name": "Delaware Court of Chancery",
            "filing_date": relative_date(-35),
            "next_hearing_date": relative_date(18),
            "description": "Legal due diligence and closing support for the acquisition of Westbridge Retail.",
        },
        {
            "case_number": "CM-2026-032",
            "title": "Chen Employment Agreement",
            "client_id": "CL-003",
            "case_type": "Employment",
            "status": "Pending",
            "priority": "Medium",
            "assigned_lawyer": "Alex Morgan",
            "court_name": "Not applicable",
            "filing_date": relative_date(-21),
            "next_hearing_date": None,
            "description": "Executive employment agreement review, negotiation, and restrictive covenant analysis.",
        },
        {
            "case_number": "CM-2026-027",
            "title": "Harbor Point Lease Review",
            "client_id": "CL-004",
            "case_type": "Real Estate",
            "status": "Active",
            "priority": "Medium",
            "assigned_lawyer": "Jordan Lee",
            "court_name": "Suffolk County Land Court",
            "filing_date": relative_date(-62),
            "next_hearing_date": relative_date(24),
            "description": "Review and negotiation of a commercial waterfront property lease.",
        },
        {
            "case_number": "CM-2026-019",
            "title": "Orion Trademark Portfolio",
            "client_id": "CL-005",
            "case_type": "IP",
            "status": "Pending",
            "priority": "Low",
            "assigned_lawyer": "Priya Shah",
            "court_name": "USPTO Trademark Trial and Appeal Board",
            "filing_date": relative_date(-88),
            "next_hearing_date": None,
            "description": "Portfolio audit and renewal strategy for domestic food and beverage marks.",
        },
        {
            "case_number": "CM-2026-014",
            "title": "Orion Distribution Dispute",
            "client_id": "CL-005",
            "case_type": "Litigation",
            "status": "Active",
            "priority": "High",
            "assigned_lawyer": "Jordan Lee",
            "court_name": "King County Superior Court",
            "filing_date": relative_date(-29),
            "next_hearing_date": relative_date(21),
            "description": "Distribution agreement dispute involving territorial exclusivity and unpaid invoices.",
        },
        {
            "case_number": "CM-2025-112",
            "title": "Parker Settlement",
            "client_id": "CL-006",
            "case_type": "Litigation",
            "status": "Closed",
            "priority": "Low",
            "assigned_lawyer": "Jordan Lee",
            "court_name": "District of Columbia Superior Court",
            "filing_date": relative_date(-190),
            "next_hearing_date": None,
            "description": "Resolved civil settlement matter. Final releases and payment confirmation received.",
        },
    ]


def get_seed_tasks() -> list[dict]:
    return [
        {
            "title": "File Meridian witness list",
            "case_number": "CM-2026-041",
            "assigned_to": "Alex Morgan",
            "due_date": relative_date(2),
            "priority": "High",
            "status": "In Progress",
            "description": "Prepare and file complete witness disclosure list with court.",
        },
        {
            "title": "Finalize Apex disclosure schedules",
            "case_number": "CM-2026-038",
            "assigned_to": "Priya Shah",
            "due_date": relative_date(5),
            "priority": "High",
            "status": "Pending",
            "description": "Complete disclosure schedules review before closing.",
        },
        {
            "title": "Send revised agreement to client",
            "case_number": "CM-2026-032",
            "assigned_to": "Alex Morgan",
            "due_date": relative_date(8),
            "priority": "Medium",
            "status": "Pending",
            "description": "Email draft executive employment contract with comments.",
        },
        {
            "title": "File notice of representation",
            "case_number": "CM-2026-027",
            "assigned_to": "Jordan Lee",
            "due_date": relative_date(-1),
            "priority": "High",
            "status": "Pending",
            "description": "Formal notice of appearance at Suffolk County Land Court.",
        },
        {
            "title": "Archive Parker matter documents",
            "case_number": "CM-2025-112",
            "assigned_to": "Jordan Lee",
            "due_date": relative_date(-12),
            "priority": "Low",
            "status": "Completed",
            "description": "Final settlement documents filed and archived.",
        },
    ]


def create_sample_pdf_bytes(title: str = "Legal Document", subtitle: str = "Matter Notice", lines: list[str] | None = None) -> bytes:
    stream_content = f"BT /F1 14 Tf 50 720 Td ({title}) Tj ET\n"
    stream_content += f"BT /F1 10 Tf 50 700 Td ({subtitle}) Tj ET\n"
    y = 660
    default_lines = lines or [
        "CaseMate AI Legal Practice Management Matter Document.",
        "Important hearing date scheduled for 2026-11-14.",
        "Filing deadline set for 2026-11-07.",
        "All terms and conditions remain subject to final verification."
    ]
    for line in default_lines:
        safe_line = line.replace("(", "\\(").replace(")", "\\)")
        stream_content += f"BT /F1 10 Tf 50 {y} Td ({safe_line}) Tj ET\n"
        y -= 22

    stream_bytes = stream_content.encode("latin1")
    return (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n"
        b"4 0 obj << /Length " + str(len(stream_bytes)).encode("ascii") + b" >>\nstream\n"
        + stream_bytes +
        b"\nendstream\nendobj\n"
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
        b"xref\n0 6\n0000000000 65535 f \n"
        b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n50\n%%EOF\n"
    )


def create_sample_docx_bytes() -> bytes:
    import docx
    d = docx.Document()
    d.add_heading("Acquisition Checklist & Diligence Schedule", level=1)
    d.add_paragraph("Matter: Apex Retail Acquisition (Case CM-2026-038)")
    d.add_paragraph("Client: Apex Retail Group. Target: Northstar Retail LLC.")
    d.add_paragraph("Key Closing Milestones:")
    d.add_paragraph("1. Preliminary due diligence completion deadline: 2026-11-20.")
    d.add_paragraph("2. Final purchase agreement execution date: 2026-12-01.")
    d.add_paragraph("3. Regulatory filing date with FTC: 2026-12-10.")
    d.add_paragraph("4. Final closing and escrow release date: 2026-12-18.")
    buffer = io.BytesIO()
    d.save(buffer)
    return buffer.getvalue()


SEED_DOCUMENTS = [
    {
        "original_filename": "Motion for Summary Judgment.pdf",
        "case_number": "CM-2026-041",
        "document_type": "Court filing",
        "description": "Formal summary judgment notice filed with San Francisco Superior Court.",
        "content_type": "application/pdf",
        "generator": create_sample_pdf_bytes,
        "extension": ".pdf",
    },
    {
        "original_filename": "Acquisition Checklist.docx",
        "case_number": "CM-2026-038",
        "document_type": "Working document",
        "description": "Legal diligence and closing workflow schedule.",
        "content_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "generator": create_sample_docx_bytes,
        "extension": ".docx",
    },
    {
        "original_filename": "Employment Agreement v3.pdf",
        "case_number": "CM-2026-032",
        "document_type": "Contract",
        "description": "Executive employment contract agreement draft.",
        "content_type": "application/pdf",
        "generator": create_sample_pdf_bytes,
        "extension": ".pdf",
    },
]


def seed_database():
    """Idempotently seeds clients, cases, tasks, and documents from demoData.ts."""
    from sqlalchemy import text
    Base.metadata.create_all(bind=engine)
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    # Safe schema migration for new columns on SQLite
    with engine.connect() as conn:
        try:
            rem_cols = [c[1] for c in conn.execute(text("PRAGMA table_info(scheduled_reminders)")).fetchall()]
            if rem_cols:
                if "claimed_at" not in rem_cols:
                    conn.execute(text("ALTER TABLE scheduled_reminders ADD COLUMN claimed_at DATETIME"))
                if "worker_id" not in rem_cols:
                    conn.execute(text("ALTER TABLE scheduled_reminders ADD COLUMN worker_id VARCHAR(100)"))
                conn.commit()
        except Exception:
            pass

    db = SessionLocal()

    inserted_clients = 0
    inserted_cases = 0
    inserted_tasks = 0
    inserted_documents = 0

    try:
        # Seed Clients
        for client_data in SEED_CLIENTS:
            existing = db.query(Client).filter(Client.id == client_data["id"]).first()
            if not existing:
                client = Client(**client_data)
                db.add(client)
                inserted_clients += 1

        db.commit()

        # Seed Cases
        for case_data in get_seed_cases():
            existing = (
                db.query(Case)
                .filter(Case.case_number == case_data["case_number"])
                .first()
            )
            if not existing:
                case = Case(**case_data)
                db.add(case)
                inserted_cases += 1

        db.commit()

        # Seed Tasks
        for task_data in get_seed_tasks():
            existing = db.query(Task).filter(Task.title == task_data["title"]).first()
            if not existing:
                case_num = task_data.pop("case_number")
                linked_case = db.query(Case).filter(Case.case_number == case_num).first()
                task = Task(
                    **task_data,
                    case_id=linked_case.id if linked_case else None,
                    client_id=linked_case.client_id if linked_case else None,
                )
                db.add(task)
                inserted_tasks += 1

        db.commit()

        # Seed Documents
        for doc_item in SEED_DOCUMENTS:
            existing = (
                db.query(Document)
                .filter(Document.original_filename == doc_item["original_filename"])
                .first()
            )
            if not existing:
                case_num = doc_item["case_number"]
                linked_case = db.query(Case).filter(Case.case_number == case_num).first()
                stored_name = f"{uuid.uuid4().hex}{doc_item['extension']}"
                disk_path = settings.UPLOAD_DIR / stored_name
                file_bytes = doc_item["generator"]()
                with open(disk_path, "wb") as f:
                    f.write(file_bytes)

                doc = Document(
                    filename=stored_name,
                    original_filename=doc_item["original_filename"],
                    file_path=str(disk_path),
                    content_type=doc_item["content_type"],
                    file_size=len(file_bytes),
                    document_type=doc_item["document_type"],
                    description=doc_item["description"],
                    case_id=linked_case.id if linked_case else None,
                    client_id=linked_case.client_id if linked_case else None,
                )
                db.add(doc)
                inserted_documents += 1

        db.commit()

        total_clients = db.query(Client).count()
        total_cases = db.query(Case).count()
        total_tasks = db.query(Task).count()
        total_documents = db.query(Document).count()

        print(
            f"[+] Seed completed: {inserted_clients} clients, {inserted_cases} cases, {inserted_tasks} tasks, {inserted_documents} documents added."
        )
        print(f"[*] Total in database: {total_clients} clients, {total_cases} cases, {total_tasks} tasks, {total_documents} documents.")
        return {
            "inserted_clients": inserted_clients,
            "inserted_cases": inserted_cases,
            "inserted_tasks": inserted_tasks,
            "inserted_documents": inserted_documents,
            "total_clients": total_clients,
            "total_cases": total_cases,
            "total_tasks": total_tasks,
            "total_documents": total_documents,
        }
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()

