from app.routers.cases import router as cases_router
from app.routers.clients import router as clients_router
from app.routers.tasks import router as tasks_router
from app.routers.documents import router as documents_router
from app.routers.ai import router as ai_router
from app.routers.auth import router as auth_router
from app.routers.whatsapp import router as whatsapp_router

__all__ = [
    "cases_router",
    "clients_router",
    "tasks_router",
    "documents_router",
    "ai_router",
    "auth_router",
    "whatsapp_router",
]
