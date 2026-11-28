"""Document text extraction and chunking service."""

import os
import logging
from sqlalchemy.orm import Session
from app.models.document import Document
from app.models.document_chunk import DocumentChunk

logger = logging.getLogger(__name__)


def extract_pdf_text(file_path: str) -> list[dict]:
    """Extract text from each page of a PDF. Returns [{page: 1, text: "..."}]."""
    from pypdf import PdfReader

    if not os.path.isfile(file_path):
        raise FileNotFoundError(f"PDF file not found: {file_path}")

    reader = PdfReader(file_path)
    pages: list[dict] = []
    for i, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append({"page": i, "text": text})
    return pages


def extract_docx_text(file_path: str) -> list[dict]:
    """Extract text from a DOCX file. Returns [{page: 1, text: "..."}]."""
    from docx import Document as DocxDocument

    if not os.path.isfile(file_path):
        raise FileNotFoundError(f"DOCX file not found: {file_path}")

    doc = DocxDocument(file_path)
    full_text = "\n".join(
        para.text.strip() for para in doc.paragraphs if para.text.strip()
    )
    if not full_text:
        return []
    return [{"page": 1, "text": full_text}]


def chunk_text(
    pages: list[dict], chunk_size: int = 1500, overlap: int = 200
) -> list[dict]:
    """Split extracted pages into overlapping chunks preserving page refs."""
    if not pages:
        return []

    chunks: list[dict] = []
    chunk_index = 0

    for page_info in pages:
        page_num = page_info["page"]
        text = page_info["text"]

        if len(text) <= chunk_size:
            chunks.append({
                "chunk_index": chunk_index,
                "page_number": page_num,
                "content": text,
                "char_count": len(text),
            })
            chunk_index += 1
        else:
            start = 0
            while start < len(text):
                end = start + chunk_size
                if end < len(text):
                    for sep in (". ", ".\n", "\n\n", "\n", " "):
                        bp = text.rfind(sep, start + chunk_size // 2, end)
                        if bp != -1:
                            end = bp + len(sep)
                            break
                chunk_content = text[start:end].strip()
                if chunk_content:
                    chunks.append({
                        "chunk_index": chunk_index,
                        "page_number": page_num,
                        "content": chunk_content,
                        "char_count": len(chunk_content),
                    })
                    chunk_index += 1
                start = max(start + 1, end - overlap)
    return chunks


def process_document(document_id: int, db: Session) -> dict:
    """Full pipeline: extract text, chunk, and store in DB."""
    document = db.query(Document).filter(Document.id == document_id).first()
    if not document:
        return {"document_id": document_id, "processed": False, "chunk_count": 0,
                "total_chars": 0, "message": f"Document {document_id} not found."}

    existing = db.query(DocumentChunk).filter(
        DocumentChunk.document_id == document_id
    ).count()
    if existing > 0:
        total = sum(c.char_count for c in db.query(DocumentChunk).filter(
            DocumentChunk.document_id == document_id).all())
        return {"document_id": document_id, "processed": True,
                "chunk_count": existing, "total_chars": total,
                "message": f"Already processed with {existing} chunks."}

    file_path = document.file_path
    ct = (document.content_type or "").lower()

    try:
        if "pdf" in ct or file_path.lower().endswith(".pdf"):
            pages = extract_pdf_text(file_path)
        elif "docx" in ct or "wordprocessingml" in ct or file_path.lower().endswith(".docx"):
            pages = extract_docx_text(file_path)
        else:
            return {"document_id": document_id, "processed": False, "chunk_count": 0,
                    "total_chars": 0, "message": f"Unsupported type: {ct}. Only PDF/DOCX supported."}
    except FileNotFoundError as e:
        return {"document_id": document_id, "processed": False, "chunk_count": 0,
                "total_chars": 0, "message": str(e)}
    except Exception as e:
        logger.exception("Error extracting text from document %d", document_id)
        return {"document_id": document_id, "processed": False, "chunk_count": 0,
                "total_chars": 0, "message": f"Extraction error: {e}"}

    if not pages:
        return {"document_id": document_id, "processed": False, "chunk_count": 0,
                "total_chars": 0,
                "message": "No text extracted. If scanned PDF, OCR is not supported. Upload a text-based PDF or DOCX."}

    chunks = chunk_text(pages)
    if not chunks:
        return {"document_id": document_id, "processed": False, "chunk_count": 0,
                "total_chars": 0, "message": "Extraction succeeded but produced no usable chunks."}

    total_chars = 0
    for cd in chunks:
        db.add(DocumentChunk(
            document_id=document_id, chunk_index=cd["chunk_index"],
            page_number=cd["page_number"], content=cd["content"],
            char_count=cd["char_count"],
        ))
        total_chars += cd["char_count"]
    db.commit()

    return {"document_id": document_id, "processed": True,
            "chunk_count": len(chunks), "total_chars": total_chars,
            "message": f"Processed: {len(chunks)} chunks, {total_chars} chars."}

