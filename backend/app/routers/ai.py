"""AI Assistant API router — chat, document processing, summarization, date extraction."""

import json
import logging
from datetime import date, datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database import get_db
from app.config import settings
from app.models.document import Document
from app.models.document_chunk import DocumentChunk
from app.models.court_order_analysis import CourtOrderAnalysisRecord
from app.models.conversation import Conversation, ChatMessage
from app.models.case import Case
from app.models.user import User, UserRole
from app.auth import get_current_user, require_lawyer_or_admin
from app.services import document_processor, ai_provider, rag_service
from app.services import court_order_reader
from app.schemas.ai import (
    ChatRequest, ChatResponse, SourceRef,
    ConversationListItem, ConversationDetailResponse, MessageResponse,
    DocumentProcessingResponse, SummarizeRequest, SummarizeResponse,
    DateExtractionResponse, ExtractedDate, AIConfigStatus,
)
from app.schemas.court_order import (
    CourtOrderAnalysis,
    CourtOrderAnalyzeRequest,
    CourtOrderAnalyzeResponse,
    CourtOrderApprovalRequest,
    CourtOrderApprovalResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["AI Assistant"])
COURT_ORDER_DISCLAIMER = court_order_reader.COURT_ORDER_DISCLAIMER


def _read_court_order_pdf(document_id: int, db: Session) -> tuple[Document, list[dict], int]:
    document = db.query(Document).filter(Document.id == document_id).first()
    if not document:
        raise HTTPException(status_code=404, detail="Court order document not found.")

    if (
        Path(document.file_path).suffix.lower() != ".pdf"
        or (document.content_type or "").lower() != "application/pdf"
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="AI Court Order Reader accepts PDF documents only.",
        )

    upload_root = settings.UPLOAD_DIR.resolve()
    file_path = Path(document.file_path).resolve()
    try:
        file_path.relative_to(upload_root)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The document is not stored in the configured upload directory.",
        ) from exc

    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="The court order PDF is unavailable.")

    try:
        pages = document_processor.extract_pdf_text(str(file_path))
        page_count = len(PdfReader(str(file_path)).pages)
    except (PdfReadError, OSError, ValueError) as exc:
        logger.warning("Unable to read court order PDF %s: %s", document_id, exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The uploaded PDF could not be read. Check the file and upload it again.",
        ) from exc

    return document, pages, page_count


def _check_analysis_page_references(analysis: CourtOrderAnalysis, page_count: int) -> None:
    findings = [
        analysis.case_number,
        analysis.court_name,
        analysis.court_location,
        analysis.petitioner_name,
        analysis.respondent_name,
        analysis.judge_name,
        analysis.order_date,
        analysis.next_hearing_date,
        analysis.hearing_purpose,
        *analysis.important_instructions,
        *analysis.lawyer_action_items,
    ]
    for finding in findings:
        if finding.verified and any(page > page_count for page in finding.page_numbers):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A lawyer-verified source page is outside the uploaded PDF.",
            )


# ─── Configuration status ────────────────────────────────────────────

@router.get("/config/status", response_model=AIConfigStatus)
def get_config_status():
    """Check whether the AI provider is configured."""
    configured = settings.is_ai_configured
    msg = ""
    if not configured:
        msg = (
            "AI is not configured. Set AI_API_KEY in your .env file. "
            "Supported providers: gemini, openai, groq, openrouter, xai, custom. "
            "Set AI_PROVIDER=mock for testing without an API key."
        )
    return AIConfigStatus(
        configured=configured,
        provider=settings.AI_PROVIDER,
        model=settings.AI_MODEL,
        message=msg,
    )


# ─── Court order reader ──────────────────────────────────────────────

@router.post("/court-orders/analyze", response_model=CourtOrderAnalyzeResponse)
def analyze_court_order(
    payload: CourtOrderAnalyzeRequest,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Analyze an uploaded PDF without changing the document or official case record."""
    document, pages, page_count = _read_court_order_pdf(payload.document_id, db)
    case = db.query(Case).filter(Case.id == payload.case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Selected case not found.")
    if document.case_id is not None and document.case_id != case.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document is already linked to a different case.",
        )
    if document.client_id is not None and document.client_id != case.client_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The document is linked to a different client than the selected case.",
        )
    if not pages:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "ocr_required",
                "message": (
                    "No selectable text was found in this PDF. It may be scanned; "
                    "OCR is required before the order can be analyzed."
                ),
            },
        )

    try:
        analysis = court_order_reader.analyze_court_order(
            pages=pages,
            page_count=page_count,
            case_context={
                "case_number": case.case_number,
                "title": case.title,
                "court_name": case.court_name,
            },
        )
    except court_order_reader.CourtOrderTextTooLong as exc:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=str(exc),
        ) from exc
    except court_order_reader.InvalidCourtOrderAIResponse as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    return CourtOrderAnalyzeResponse(
        document_id=document.id,
        case_id=case.id,
        document_name=document.original_filename,
        page_count=page_count,
        analysis=analysis,
        is_mock=settings.AI_PROVIDER in ("mock", "test"),
        disclaimer=COURT_ORDER_DISCLAIMER,
    )


@router.post(
    "/court-orders/{document_id}/approve",
    response_model=CourtOrderApprovalResponse,
)
def approve_court_order_analysis(
    document_id: int,
    payload: CourtOrderApprovalRequest,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Persist only lawyer-verified findings and an explicitly confirmed hearing date."""
    if not payload.lawyer_confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit lawyer review and confirmation are required before saving.",
        )
    if payload.confirm_next_hearing_date and not payload.verified_next_hearing_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter and confirm a valid next hearing date before updating the case.",
        )
    if (
        payload.confirm_next_hearing_date
        and payload.verified_next_hearing_date
        and payload.verified_next_hearing_date < date.today()
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A past date cannot be saved as the case's next hearing date.",
        )

    document, _, page_count = _read_court_order_pdf(document_id, db)
    case = db.query(Case).filter(Case.id == payload.case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Selected case not found.")
    if document.case_id is not None and document.case_id != case.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document is already linked to a different case.",
        )
    if document.client_id is not None and document.client_id != case.client_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The document is linked to a different client than the selected case.",
        )

    _check_analysis_page_references(payload.analysis, page_count)
    approved_analysis = court_order_reader.keep_only_verified_findings(payload.analysis)
    next_hearing_date_updated = False
    if payload.confirm_next_hearing_date:
        hearing = approved_analysis.next_hearing_date
        hearing.value = payload.verified_next_hearing_date.isoformat()
        hearing.status = "found"
        hearing.verified = True
        case.next_hearing_date = payload.verified_next_hearing_date.isoformat()
        next_hearing_date_updated = True

    document.case_id = case.id
    if document.client_id is None:
        document.client_id = case.client_id

    record = (
        db.query(CourtOrderAnalysisRecord)
        .filter(CourtOrderAnalysisRecord.document_id == document.id)
        .first()
    )
    if record is None:
        record = CourtOrderAnalysisRecord(document_id=document.id)
        db.add(record)

    record.case_id = case.id
    record.approved_by_id = current_user.id
    record.analysis_json = json.dumps(
        approved_analysis.model_dump(mode="json"),
        ensure_ascii=False,
    )
    record.approved_at = datetime.now(timezone.utc)

    try:
        db.commit()
        db.refresh(record)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not save approved court order analysis for document %d", document_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="The approved court order analysis could not be saved.",
        ) from exc

    return CourtOrderApprovalResponse(
        analysis_id=record.id,
        document_id=document.id,
        case_id=case.id,
        next_hearing_date_updated=next_hearing_date_updated,
        message=(
            "Verified findings saved and document linked to the selected case."
            if not next_hearing_date_updated
            else "Verified findings saved, document linked, and confirmed next hearing date updated."
        ),
        disclaimer=COURT_ORDER_DISCLAIMER,
    )


# ─── Chat ─────────────────────────────────────────────────────────────

@router.post("/chat", response_model=ChatResponse)
def chat(
    req: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send a message and receive an AI-generated response scoped to user authorization."""
    # 0. Enforce case-level authorization if case_id or document_id specified
    if req.case_id:
        c = db.query(Case).filter(Case.id == req.case_id).first()
        if not c:
            raise HTTPException(404, f"Case {req.case_id} not found.")
        if current_user.role == UserRole.STAFF.value:
            from app.models.task import Task
            has_task = db.query(Task).filter(
                Task.case_id == c.id,
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
            ).first() is not None
            is_assigned = current_user.full_name.lower() in (c.assigned_lawyer or "").lower()
            if not (has_task or is_assigned):
                raise HTTPException(403, "You are not authorized to query this case.")

    if req.document_id:
        doc = db.query(Document).filter(Document.id == req.document_id).first()
        if not doc:
            raise HTTPException(404, f"Document {req.document_id} not found.")
        if current_user.role == UserRole.STAFF.value and doc.case_id:
            from app.models.task import Task
            has_task = db.query(Task).filter(
                Task.case_id == doc.case_id,
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
            ).first() is not None
            if not has_task:
                raise HTTPException(403, "You are not authorized to query this document.")

    # 1. Resolve or create conversation
    conversation: Conversation | None = None
    if req.conversation_id:
        conversation = db.query(Conversation).filter(
            Conversation.id == req.conversation_id
        ).first()
        if not conversation:
            raise HTTPException(404, "Conversation not found.")

    if conversation is None:
        title = req.message[:80].strip() or "New conversation"
        conversation = Conversation(title=title, case_id=req.case_id)
        db.add(conversation)
        db.flush()

    # 2. Save user message
    user_msg = ChatMessage(
        conversation_id=conversation.id,
        role="user",
        content=req.message,
    )
    db.add(user_msg)
    db.flush()

    # 3. Retrieve relevant chunks for context
    chunks: list[dict] = []
    if req.document_id:
        chunks = rag_service.retrieve_chunks(
            req.message, db, document_id=req.document_id
        )
    elif req.case_id:
        chunks = rag_service.retrieve_chunks(
            req.message, db, case_id=req.case_id
        )

    context = rag_service.build_context(chunks)

    # 4. Build conversation history from previous messages
    prev_messages = (
        db.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conversation.id)
        .filter(ChatMessage.id != user_msg.id)
        .order_by(ChatMessage.created_at.asc())
        .all()
    )
    history = [{"role": m.role, "content": m.content} for m in prev_messages]

    # 5. Call AI
    sources: list[SourceRef] = []
    try:
        result = rag_service.answer_with_context(req.message, context, history)
        answer = result["answer"]

        # Build source refs from retrieved chunks
        seen = set()
        for ch in chunks:
            key = (ch["document_name"], ch.get("page_number"))
            if key not in seen:
                seen.add(key)
                sources.append(SourceRef(
                    document_name=ch["document_name"],
                    page=ch.get("page_number"),
                    chunk_preview=ch["content"][:120] + "..." if len(ch["content"]) > 120 else ch["content"],
                ))
    except ValueError as e:
        answer = str(e)

    # 6. Save assistant response
    sources_json = json.dumps([s.model_dump() for s in sources]) if sources else None
    assistant_msg = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=answer,
        sources=sources_json,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(conversation)

    return ChatResponse(
        message=answer,
        conversation_id=conversation.id,
        sources=sources,
        ai_configured=settings.is_ai_configured,
    )


# ─── Conversations ────────────────────────────────────────────────────

@router.get("/conversations", response_model=list[ConversationListItem])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all conversations, newest first."""
    convs = (
        db.query(Conversation)
        .order_by(Conversation.updated_at.desc())
        .all()
    )
    result = []
    for c in convs:
        # If staff, filter out conversations for cases they cannot access
        if current_user.role == UserRole.STAFF.value and c.case_id:
            from app.models.task import Task
            has_task = db.query(Task).filter(
                Task.case_id == c.case_id,
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
            ).first() is not None
            if not has_task:
                continue

        msg_count = db.query(func.count(ChatMessage.id)).filter(
            ChatMessage.conversation_id == c.id
        ).scalar() or 0
        case_number = None
        if c.case_id:
            case_obj = db.query(Case).filter(Case.id == c.case_id).first()
            case_number = case_obj.case_number if case_obj else None
        result.append(ConversationListItem(
            id=c.id, title=c.title, case_id=c.case_id,
            case_number=case_number, message_count=msg_count,
            created_at=c.created_at, updated_at=c.updated_at,
        ))
    return result


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get a conversation with all its messages."""
    conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not conv:
        raise HTTPException(404, "Conversation not found.")

    if current_user.role == UserRole.STAFF.value and conv.case_id:
        from app.models.task import Task
        has_task = db.query(Task).filter(
            Task.case_id == conv.case_id,
            Task.assigned_to.ilike(f"%{current_user.full_name}%"),
        ).first() is not None
        if not has_task:
            raise HTTPException(403, "You are not authorized to view this conversation.")

    case_number = None
    if conv.case_id:
        case_obj = db.query(Case).filter(Case.id == conv.case_id).first()
        case_number = case_obj.case_number if case_obj else None

    messages_out = []
    for m in conv.messages:
        sources = []
        if m.sources:
            try:
                sources = [SourceRef(**s) for s in json.loads(m.sources)]
            except (json.JSONDecodeError, TypeError):
                pass
        messages_out.append(MessageResponse(
            id=m.id, role=m.role, content=m.content,
            sources=sources, created_at=m.created_at,
        ))

    return ConversationDetailResponse(
        id=conv.id, title=conv.title, case_id=conv.case_id,
        case_number=case_number, messages=messages_out,
        created_at=conv.created_at, updated_at=conv.updated_at,
    )


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a conversation and its messages."""
    conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not conv:
        raise HTTPException(404, "Conversation not found.")
    db.delete(conv)
    db.commit()


# ─── Document processing ──────────────────────────────────────────────

@router.post("/documents/{document_id}/process", response_model=DocumentProcessingResponse)
def process_document_endpoint(
    document_id: int,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Extract text from a document and store as searchable chunks."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(404, "Document not found.")

    result = document_processor.process_document(document_id, db)
    return DocumentProcessingResponse(**result)


@router.get("/documents/{document_id}/status", response_model=DocumentProcessingResponse)
def get_document_status(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Check whether a document has been processed for AI."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(404, "Document not found.")

    chunk_count = db.query(func.count(DocumentChunk.id)).filter(
        DocumentChunk.document_id == document_id
    ).scalar() or 0

    total_chars = 0
    if chunk_count > 0:
        total_chars = db.query(func.sum(DocumentChunk.char_count)).filter(
            DocumentChunk.document_id == document_id
        ).scalar() or 0

    return DocumentProcessingResponse(
        document_id=document_id,
        processed=chunk_count > 0,
        chunk_count=chunk_count,
        total_chars=total_chars,
        message=f"{chunk_count} chunks available." if chunk_count else "Not yet processed.",
    )


# ─── Summarization ────────────────────────────────────────────────────

@router.post("/documents/{document_id}/summarize", response_model=SummarizeResponse)
def summarize_document(
    document_id: int,
    body: SummarizeRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Summarize a processed document using AI."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(404, "Document not found.")

    # Scoping for Staff
    if current_user.role == UserRole.STAFF.value and doc.case_id:
        from app.models.task import Task
        has_task = db.query(Task).filter(
            Task.case_id == doc.case_id,
            Task.assigned_to.ilike(f"%{current_user.full_name}%"),
        ).first() is not None
        if not has_task:
            raise HTTPException(403, "You are not authorized to summarize this document.")

    # Auto-process if needed
    chunk_count = db.query(func.count(DocumentChunk.id)).filter(
        DocumentChunk.document_id == document_id
    ).scalar() or 0
    if chunk_count == 0:
        proc = document_processor.process_document(document_id, db)
        if not proc["processed"]:
            raise HTTPException(422, proc["message"])

    chunks_data = rag_service.retrieve_chunks("", db, document_id=document_id, top_k=30)
    if not chunks_data:
        # Fallback: get all chunks directly
        raw = db.query(DocumentChunk).filter(
            DocumentChunk.document_id == document_id
        ).order_by(DocumentChunk.chunk_index).all()
        chunks_data = [{
            "document_name": doc.original_filename,
            "page_number": c.page_number,
            "content": c.content,
            "char_count": c.char_count,
        } for c in raw]

    focus = body.focus if body else None
    try:
        summary = rag_service.summarize_document_chunks(chunks_data, focus=focus)
    except ValueError as e:
        raise HTTPException(503, str(e))

    sources = []
    seen_pages = set()
    for ch in chunks_data:
        pg = ch.get("page_number")
        if pg and pg not in seen_pages:
            seen_pages.add(pg)
            sources.append(SourceRef(
                document_name=ch.get("document_name", doc.original_filename),
                page=pg,
            ))

    return SummarizeResponse(
        summary=summary,
        document_name=doc.original_filename,
        sources=sources,
    )


# ─── Date extraction ──────────────────────────────────────────────────

@router.post("/documents/{document_id}/extract-dates", response_model=DateExtractionResponse)
def extract_dates(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Extract important dates from a processed document."""
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(404, "Document not found.")

    # Scoping for Staff
    if current_user.role == UserRole.STAFF.value and doc.case_id:
        from app.models.task import Task
        has_task = db.query(Task).filter(
            Task.case_id == doc.case_id,
            Task.assigned_to.ilike(f"%{current_user.full_name}%"),
        ).first() is not None
        if not has_task:
            raise HTTPException(403, "You are not authorized to extract dates from this document.")
    if not doc:
        raise HTTPException(404, "Document not found.")

    # Auto-process if needed
    chunk_count = db.query(func.count(DocumentChunk.id)).filter(
        DocumentChunk.document_id == document_id
    ).scalar() or 0
    if chunk_count == 0:
        proc = document_processor.process_document(document_id, db)
        if not proc["processed"]:
            raise HTTPException(422, proc["message"])

    raw = db.query(DocumentChunk).filter(
        DocumentChunk.document_id == document_id
    ).order_by(DocumentChunk.chunk_index).all()
    chunks_data = [{
        "document_name": doc.original_filename,
        "page_number": c.page_number,
        "content": c.content,
        "char_count": c.char_count,
    } for c in raw]

    try:
        dates = rag_service.extract_dates_from_chunks(chunks_data)
    except ValueError as e:
        raise HTTPException(503, str(e))

    extracted = [ExtractedDate(**d) for d in dates]
    sources = []
    seen_pages = set()
    for ch in chunks_data:
        pg = ch.get("page_number")
        if pg and pg not in seen_pages:
            seen_pages.add(pg)
            sources.append(SourceRef(
                document_name=doc.original_filename, page=pg,
            ))

    return DateExtractionResponse(
        dates=extracted,
        document_name=doc.original_filename,
        sources=sources,
    )

