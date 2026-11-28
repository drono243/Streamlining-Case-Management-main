"""RAG retrieval service — keyword-based chunk search and context building."""

import json
import logging
from sqlalchemy.orm import Session
from sqlalchemy import or_

from app.models.document_chunk import DocumentChunk
from app.models.document import Document
from app.services.ai_provider import get_ai_completion, LEGAL_SYSTEM_PROMPT

logger = logging.getLogger(__name__)


def retrieve_chunks(
    query: str,
    db: Session,
    case_id: int | None = None,
    document_id: int | None = None,
    top_k: int = 10,
) -> list[dict]:
    """Find relevant document chunks using keyword search.

    Returns list of dicts with chunk content and document metadata.
    """
    # Build base query joining chunks with documents
    q = db.query(DocumentChunk, Document).join(
        Document, DocumentChunk.document_id == Document.id
    )

    # Scope by document or case
    if document_id is not None:
        q = q.filter(DocumentChunk.document_id == document_id)
    elif case_id is not None:
        q = q.filter(Document.case_id == case_id)

    # Keyword filtering — split query into words, search with LIKE
    keywords = [w.strip().lower() for w in query.split() if len(w.strip()) >= 3]
    if keywords:
        filters = []
        for kw in keywords[:8]:  # limit to 8 keywords
            filters.append(DocumentChunk.content.ilike(f"%{kw}%"))
        q = q.filter(or_(*filters))

    results = q.order_by(DocumentChunk.document_id, DocumentChunk.chunk_index).limit(top_k).all()

    chunks = []
    for chunk, doc in results:
        chunks.append({
            "chunk_id": chunk.id,
            "document_id": doc.id,
            "document_name": doc.original_filename,
            "page_number": chunk.page_number,
            "chunk_index": chunk.chunk_index,
            "content": chunk.content,
            "char_count": chunk.char_count,
        })

    return chunks


def build_context(chunks: list[dict]) -> str:
    """Format retrieved chunks into a context string with source references."""
    if not chunks:
        return ""

    parts = []
    for i, chunk in enumerate(chunks, 1):
        source = f"[Source: {chunk['document_name']}"
        if chunk.get("page_number"):
            source += f", Page {chunk['page_number']}"
        source += "]"
        parts.append(f"--- Excerpt {i} {source} ---\n{chunk['content']}")

    return "\n\n".join(parts)


def answer_with_context(
    query: str,
    context: str,
    conversation_history: list[dict] | None = None,
) -> dict:
    """Call AI provider with context and conversation history.

    Returns {answer: str, sources: list[dict]}.
    """
    messages: list[dict] = [{"role": "system", "content": LEGAL_SYSTEM_PROMPT}]

    if context:
        context_msg = (
            "Use the following document excerpts to answer the user's question. "
            "Cite specific sources when referencing document content. "
            "If the excerpts do not contain relevant information, say so.\n\n"
            f"{context}"
        )
        messages.append({"role": "system", "content": context_msg})

    # Add conversation history (last 10 messages to stay within limits)
    if conversation_history:
        for msg in conversation_history[-10:]:
            messages.append({
                "role": msg.get("role", "user"),
                "content": msg.get("content", ""),
            })

    messages.append({"role": "user", "content": query})

    answer = get_ai_completion(messages)

    return {"answer": answer, "sources": []}


def summarize_document_chunks(chunks: list[dict], focus: str | None = None) -> str:
    """Ask AI to summarize document chunks."""
    context = build_context(chunks)
    if not context:
        return "No document content available to summarize."

    prompt = "Summarize the following document content comprehensively."
    if focus:
        prompt += f" Focus particularly on: {focus}"
    prompt += (
        "\n\nInclude: key parties, important dates, main obligations, "
        "and critical terms. Reference source pages where possible."
    )

    messages = [
        {"role": "system", "content": LEGAL_SYSTEM_PROMPT},
        {"role": "system", "content": f"Document content:\n\n{context}"},
        {"role": "user", "content": prompt},
    ]

    return get_ai_completion(messages)


def extract_dates_from_chunks(chunks: list[dict]) -> list[dict]:
    """Ask AI to extract important dates from document chunks."""
    context = build_context(chunks)
    if not context:
        return []

    prompt = (
        "Extract ALL important dates from the following document content. "
        "For each date found, provide:\n"
        '- "date": the date as written in the document\n'
        '- "description": what the date refers to\n'
        '- "context": the surrounding sentence or clause\n\n'
        "Return ONLY a JSON array of objects. If no dates are found, return [].\n"
        "Do not invent dates. Only extract dates explicitly stated in the text."
    )

    messages = [
        {"role": "system", "content": LEGAL_SYSTEM_PROMPT},
        {"role": "system", "content": f"Document content:\n\n{context}"},
        {"role": "user", "content": prompt},
    ]

    response = get_ai_completion(messages, temperature=0.1)

    # Try to parse JSON from response
    try:
        # Find JSON array in response
        start = response.find("[")
        end = response.rfind("]") + 1
        if start != -1 and end > start:
            dates = json.loads(response[start:end])
            return [
                {
                    "date": d.get("date", ""),
                    "description": d.get("description", ""),
                    "context": d.get("context", ""),
                }
                for d in dates
                if d.get("date")
            ]
    except (json.JSONDecodeError, TypeError):
        logger.warning("Could not parse dates JSON from AI response")

    return []

