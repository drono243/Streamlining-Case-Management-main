import os
import uuid
from pathlib import Path
from typing import Optional, Union

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc

from app.config import settings
from app.database import get_db
from app.models.document import Document
from app.models.case import Case
from app.models.client import Client
from app.models.user import User, UserRole
from app.auth import (
    get_current_user,
    require_lawyer_or_admin,
    check_case_access,
    check_client_access,
)
from app.schemas.document import DocumentResponse

router = APIRouter(prefix="/documents", tags=["Documents"])

# Magic byte signatures for deep content verification
PDF_MAGIC = b"%PDF"
DOCX_MAGIC = b"PK\x03\x04"

ALLOWED_EXTENSIONS = {".pdf", ".docx"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",  # Browsers sometimes send this for docx
    "application/x-zip-compressed",
}


def _resolve_case(case_identifier: Optional[Union[int, str]], db: Session) -> Optional[Case]:
    """Finds a case by string case_number (e.g. 'CM-2026-041') or integer primary key."""
    if case_identifier is None:
        return None

    ident_str = str(case_identifier).strip()
    if not ident_str:
        return None

    # Lookup by exact case_number
    case = db.query(Case).filter(Case.case_number == ident_str).first()
    if case:
        return case

    # Lookup by numeric ID
    if ident_str.isdigit():
        case = db.query(Case).filter(Case.id == int(ident_str)).first()
        if case:
            return case

    return None


def _serialize_document(doc: Document) -> DocumentResponse:
    """Helper to serialize Document ORM model without exposing internal filesystem paths."""
    return DocumentResponse(
        id=doc.id,
        original_filename=doc.original_filename,
        content_type=doc.content_type,
        file_size=doc.file_size,
        document_type=doc.document_type,
        description=doc.description,
        uploaded_at=doc.uploaded_at,
        case_id=doc.case_id,
        client_id=doc.client_id,
        case_number=doc.case.case_number if doc.case else None,
        case_title=doc.case.title if doc.case else None,
        client_name=doc.client.name if doc.client else (doc.case.client.name if doc.case and doc.case.client else None),
        download_url=f"/api/documents/{doc.id}/download",
    )


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    q: Optional[str] = Query(None, description="Search by filename, case title/number, client name, or type"),
    case_id: Optional[str] = Query(None, description="Filter by case ID or case number"),
    client_id: Optional[str] = Query(None, description="Filter by client ID"),
    document_type: Optional[str] = Query(None, description="Filter by category (Court filing, Contract, Evidence, Working document, etc.)"),
    file_type: Optional[str] = Query(None, description="Filter by extension (PDF, DOCX)"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists uploaded legal documents with multi-criteria relational search and role scoping."""
    query = (
        db.query(Document)
        .outerjoin(Case, Document.case_id == Case.id)
        .outerjoin(Client, Document.client_id == Client.id)
    )

    # Scoping for Staff: only documents attached to permitted cases
    if current_user.role == UserRole.STAFF.value:
        from app.models.task import Task
        staff_case_ids = [
            t.case_id for t in db.query(Task).filter(
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
                Task.case_id.isnot(None),
            ).all()
        ]
        query = query.filter(Document.case_id.in_(staff_case_ids) if staff_case_ids else False)

    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Document.original_filename.ilike(term),
                Document.description.ilike(term),
                Document.document_type.ilike(term),
                Case.case_number.ilike(term),
                Case.title.ilike(term),
                Client.name.ilike(term),
            )
        )

    if case_id and case_id.strip():
        resolved = _resolve_case(case_id, db)
        if resolved:
            query = query.filter(Document.case_id == resolved.id)
        elif case_id.strip().isdigit():
            query = query.filter(Document.case_id == int(case_id.strip()))

    if client_id and client_id.strip():
        query = query.filter(Document.client_id == client_id.strip())

    if document_type and document_type.lower() != "all" and document_type.lower() != "all types":
        query = query.filter(Document.document_type.ilike(document_type.strip()))

    if file_type and file_type.lower() != "all" and file_type.lower() != "all types":
        ext = file_type.strip().lower()
        if not ext.startswith("."):
            ext = f".{ext}"
        query = query.filter(Document.original_filename.ilike(f"%{ext}"))

    # Order newest first
    query = query.order_by(desc(Document.uploaded_at), desc(Document.id))
    docs = query.offset(skip).limit(limit).all()

    return [_serialize_document(d) for d in docs]


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(..., description="PDF or DOCX document binary (max 10 MB)"),
    document_type: str = Form("Working document", description="Category of legal document"),
    description: Optional[str] = Form(None, description="Optional brief notes"),
    case_id: Optional[str] = Form(None, description="Linked case ID or case_number"),
    client_id: Optional[str] = Form(None, description="Linked client ID"),
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Securely uploads and indexes a legal PDF or DOCX matter file."""
    # 1. Sanitize original filename and validate extension
    raw_filename = file.filename or "uploaded_file"
    safe_basename = Path(raw_filename).name  # Prevent directory traversal attacks
    file_ext = Path(safe_basename).suffix.lower()

    if file_ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{file_ext}'. Only PDF and DOCX documents are permitted.",
        )

    # 2. Read first chunk for magic bytes inspection
    initial_chunk = await file.read(512)
    if not initial_chunk:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded document is empty.",
        )

    # Validate actual file binary signature
    if file_ext == ".pdf":
        if not initial_chunk.startswith(PDF_MAGIC):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Security validation failed: File has .pdf extension but binary content is not a valid PDF.",
            )
        effective_mime = "application/pdf"
    elif file_ext == ".docx":
        if not initial_chunk.startswith(DOCX_MAGIC):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Security validation failed: File has .docx extension but binary content is not a valid DOCX package.",
            )
        effective_mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    else:
        effective_mime = file.content_type or "application/octet-stream"

    # 3. Stream remainder to secure disk file and enforce 10 MB size limit
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    unique_stored_name = f"{uuid.uuid4().hex}{file_ext}"
    target_path = (settings.UPLOAD_DIR / unique_stored_name).resolve()

    # Defense-in-depth: Ensure path does not escape upload directory
    if not str(target_path).startswith(str(settings.UPLOAD_DIR.resolve())):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage path generated.",
        )

    total_bytes = len(initial_chunk)
    max_bytes = settings.MAX_UPLOAD_SIZE_BYTES

    try:
        with open(target_path, "wb") as dest:
            dest.write(initial_chunk)
            while chunk := await file.read(1024 * 1024):  # 1MB buffer
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    dest.close()
                    target_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                    )
                dest.write(chunk)
    except HTTPException:
        raise
    except Exception as e:
        target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to write file to storage: {str(e)}",
        )

    # 4. Resolve and validate Case and Client foreign keys
    resolved_case_id: Optional[int] = None
    resolved_client_id: Optional[str] = client_id.strip() if client_id else None

    if case_id and case_id.strip():
        found_case = _resolve_case(case_id, db)
        if not found_case:
            target_path.unlink(missing_ok=True)  # Clean up orphan file
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Linked case '{case_id}' does not exist.",
            )
        resolved_case_id = found_case.id
        if not resolved_client_id:
            resolved_client_id = found_case.client_id

    if resolved_client_id:
        found_client = db.query(Client).filter(Client.id == resolved_client_id).first()
        if not found_client:
            target_path.unlink(missing_ok=True)  # Clean up orphan file
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Linked client '{resolved_client_id}' does not exist.",
            )

    # 5. Persist Document record in database
    try:
        doc = Document(
            filename=unique_stored_name,
            original_filename=safe_basename,
            file_path=str(target_path),
            content_type=effective_mime,
            file_size=total_bytes,
            document_type=document_type.strip() if document_type else "Working document",
            description=description.strip() if description else None,
            case_id=resolved_case_id,
            client_id=resolved_client_id,
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)
    except Exception as e:
        db.rollback()
        target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database transaction failed: {str(e)}",
        )

    return _serialize_document(doc)


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document_metadata(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves document metadata with record-level authorization check."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID {document_id} not found.",
        )

    # Scoping check for Staff
    if current_user.role == UserRole.STAFF.value and doc.case_id:
        from app.models.task import Task
        staff_case_ids = [
            t.case_id for t in db.query(Task).filter(
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
                Task.case_id == doc.case_id,
            ).all()
        ]
        if not staff_case_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to view this document record.",
            )

    return _serialize_document(doc)


@router.get("/{document_id}/download")
def download_document(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Securely streams document binary with authorization verification."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID {document_id} not found.",
        )

    # Scoping check for Staff
    if current_user.role == UserRole.STAFF.value and doc.case_id:
        from app.models.task import Task
        staff_case_ids = [
            t.case_id for t in db.query(Task).filter(
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
                Task.case_id == doc.case_id,
            ).all()
        ]
        if not staff_case_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to download this document.",
            )

    file_path = Path(doc.file_path)
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The document file is no longer available on storage.",
        )

    # Sanitize download filename for Content-Disposition header
    download_filename = doc.original_filename.replace('"', '\\"')

    return FileResponse(
        path=str(file_path),
        filename=download_filename,
        media_type=doc.content_type,
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: int,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Permanently deletes a document and removes its file from disk storage."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID {document_id} not found.",
        )
    if current_user.role != UserRole.ADMIN.value:
        if doc.case and not check_case_access(doc.case, current_user, db):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to delete this document.",
            )
        if not doc.case and (
            not doc.client or not check_client_access(doc.client, current_user, db)
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to delete this document.",
            )

    # Delete physical file from disk
    try:
        file_path = Path(doc.file_path)
        if file_path.exists():
            file_path.unlink()
    except Exception as e:
        # Log or proceed: DB consistency must be maintained
        pass

    db.delete(doc)
    db.commit()
    return None
