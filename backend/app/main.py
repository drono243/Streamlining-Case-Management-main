from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import settings
from app.database import engine, Base
from app.routers import (
    cases_router,
    clients_router,
    tasks_router,
    documents_router,
    ai_router,
    auth_router,
    whatsapp_router,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure database schema is initialized on startup
    Base.metadata.create_all(bind=engine)
    # Ensure uploads storage directory exists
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
            conversation_cols = [
                c[1] for c in conn.execute(text("PRAGMA table_info(conversations)")).fetchall()
            ]
            if conversation_cols and "user_id" not in conversation_cols:
                conn.execute(
                    text("ALTER TABLE conversations ADD COLUMN user_id INTEGER REFERENCES users(id)")
                )
            if conversation_cols:
                conn.execute(
                    text(
                        "CREATE INDEX IF NOT EXISTS ix_conversations_user_id "
                        "ON conversations (user_id)"
                    )
                )
            conn.commit()
        except Exception as e:
            print(f"[!] Safe migration notice: {e}")

    # Bootstrap default administrator user if no users exist
    from app.database import SessionLocal
    from app.models.user import User, UserRole
    from app.auth import hash_password
    db = SessionLocal()
    try:
        admin_count = db.query(User).filter(User.role == UserRole.ADMIN.value).count()
        if admin_count == 0:
            if not settings.ADMIN_BOOTSTRAP_PASSWORD:
                raise RuntimeError(
                    "Set ADMIN_BOOTSTRAP_PASSWORD before starting with no administrator account."
                )
            bootstrap_admin = User(
                email=settings.ADMIN_BOOTSTRAP_EMAIL.lower().strip(),
                full_name=settings.ADMIN_BOOTSTRAP_NAME.strip(),
                hashed_password=hash_password(settings.ADMIN_BOOTSTRAP_PASSWORD),
                role=UserRole.ADMIN.value,
                is_active=True,
            )
            db.add(bootstrap_admin)
            db.commit()
            print(f"[*] Bootstrapped initial admin user: {bootstrap_admin.email}")
    except Exception as e:
        raise RuntimeError(f"Admin bootstrap failed: {e}") from e
    finally:
        db.close()

    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="FastAPI Backend for CaseMate AI Legal Practice Management SaaS.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Configure CORS strictly allowing Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
)

# Register API Routers under /api prefix
app.include_router(auth_router, prefix="/api")
app.include_router(cases_router, prefix="/api")
app.include_router(clients_router, prefix="/api")
app.include_router(tasks_router, prefix="/api")
app.include_router(documents_router, prefix="/api")
app.include_router(ai_router, prefix="/api")
app.include_router(whatsapp_router, prefix="/api")


@app.get("/", tags=["Health"])
def root():
    return {
        "service": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
        "status": "online",
        "documentation": "/docs",
        "api_prefix": "/api",
    }


@app.get("/api/health", tags=["Health"])
def health_check():
    """Validates API and database connectivity."""
    db_status = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as e:
        db_status = f"unhealthy: {str(e)}"

    return {
        "status": "healthy" if db_status == "ok" else "degraded",
        "database": db_status,
        "allowed_origins": settings.allowed_origins,
    }

