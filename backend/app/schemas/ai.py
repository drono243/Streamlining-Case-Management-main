"""Pydantic schemas for the AI Assistant module."""

from pydantic import BaseModel, Field, ConfigDict
from typing import Optional
from datetime import datetime


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=5000)
    conversation_id: Optional[int] = None
    case_id: Optional[int] = None
    document_id: Optional[int] = None


class SourceRef(BaseModel):
    document_name: str
    page: Optional[int] = None
    chunk_preview: str = ""


class ChatResponse(BaseModel):
    message: str
    conversation_id: int
    sources: list[SourceRef] = []
    ai_configured: bool = True


class MessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: str
    content: str
    sources: list[SourceRef] = []
    created_at: datetime


class ConversationListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    case_id: Optional[int] = None
    case_number: Optional[str] = None
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class ConversationDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    case_id: Optional[int] = None
    case_number: Optional[str] = None
    messages: list[MessageResponse] = []
    created_at: datetime
    updated_at: datetime


class DocumentProcessingResponse(BaseModel):
    document_id: int
    processed: bool
    chunk_count: int = 0
    total_chars: int = 0
    message: str = ""


class SummarizeRequest(BaseModel):
    focus: Optional[str] = None


class SummarizeResponse(BaseModel):
    summary: str
    document_name: str
    sources: list[SourceRef] = []


class ExtractedDate(BaseModel):
    date: str
    description: str
    context: str = ""


class DateExtractionResponse(BaseModel):
    dates: list[ExtractedDate] = []
    document_name: str
    sources: list[SourceRef] = []


class AIConfigStatus(BaseModel):
    configured: bool
    provider: str
    model: str
    message: str = ""

