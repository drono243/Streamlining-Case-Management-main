from app.schemas.client import (
    ClientBase,
    ClientCreate,
    ClientUpdate,
    ClientResponse,
    ClientDetailResponse,
)
from app.schemas.case import (
    CaseBase,
    CaseCreate,
    CaseUpdate,
    CaseResponse,
)
from app.schemas.task import (
    TaskBase,
    TaskCreate,
    TaskUpdate,
    TaskResponse,
)
from app.schemas.auth import (
    UserBase,
    UserCreate,
    UserResponse,
    TokenResponse,
    LoginRequest,
)
from app.schemas.whatsapp import (
    WhatsAppConfigStatus,
    SendMessageRequest,
    WhatsAppMessageResponse,
    WhatsAppContactResponse,
    ReminderCreate,
    ReminderResponse,
)
from app.schemas.document import DocumentResponse
from app.schemas.ai import (
    ChatRequest,
    ChatResponse,
    SourceRef,
    ConversationListItem,
    ConversationDetailResponse,
    MessageResponse,
    DocumentProcessingResponse,
    SummarizeRequest,
    SummarizeResponse,
    ExtractedDate,
    DateExtractionResponse,
    AIConfigStatus,
)

__all__ = [
    "ClientBase",
    "ClientCreate",
    "ClientUpdate",
    "ClientResponse",
    "ClientDetailResponse",
    "CaseBase",
    "CaseCreate",
    "CaseUpdate",
    "CaseResponse",
    "TaskBase",
    "TaskCreate",
    "TaskUpdate",
    "TaskResponse",
    "DocumentResponse",
    "ChatRequest",
    "ChatResponse",
    "SourceRef",
    "ConversationListItem",
    "ConversationDetailResponse",
    "MessageResponse",
    "DocumentProcessingResponse",
    "SummarizeRequest",
    "SummarizeResponse",
    "ExtractedDate",
    "DateExtractionResponse",
    "AIConfigStatus",
]
