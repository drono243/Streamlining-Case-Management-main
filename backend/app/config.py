import logging
import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

# Load .env relative to backend root
BASE_DIR = Path(__file__).resolve().parent.parent
env_path = BASE_DIR / ".env"
load_dotenv(dotenv_path=env_path)


def _resolve_jwt_secret_key(environment: str, configured_key: str) -> str:
    key = configured_key.strip()
    is_production = environment.lower() in ("production", "prod")
    is_placeholder = any(
        marker in key.lower()
        for marker in ("insecure", "replace", "placeholder", "your_", "change_me")
    )

    if not key or is_placeholder:
        if is_production:
            raise RuntimeError("Set a non-placeholder JWT_SECRET_KEY in production.")
        logging.getLogger(__name__).warning(
            "JWT_SECRET_KEY is unset or a placeholder; using a temporary development key. "
            "Sessions will expire when the application restarts."
        )
        return secrets.token_urlsafe(48)

    if is_production and len(key) < 32:
        raise RuntimeError("JWT_SECRET_KEY must contain at least 32 characters in production.")
    return key


class Settings:
    PROJECT_NAME: str = os.getenv("PROJECT_NAME", "CaseMate AI API")
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    DEBUG: bool = os.getenv("DEBUG", "True").lower() in ("true", "1", "t")

    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./casemate.db")

    ALLOWED_ORIGINS_RAW: str = os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:8443,http://127.0.0.1:8443"
    )

    @property
    def allowed_origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.ALLOWED_ORIGINS_RAW.split(",")
            if origin.strip()
        ]

    HOST: str = os.getenv("HOST", "127.0.0.1")
    PORT: int = int(os.getenv("PORT", "8000"))

    # Authentication & JWT configuration
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "").strip()
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))  # 24 hours default

    # Admin bootstrap credentials (used to initialize root admin if no users exist)
    ADMIN_BOOTSTRAP_EMAIL: str = os.getenv("ADMIN_BOOTSTRAP_EMAIL", "admin@casemate.ai")
    ADMIN_BOOTSTRAP_PASSWORD: str = os.getenv("ADMIN_BOOTSTRAP_PASSWORD", "").strip()
    ADMIN_BOOTSTRAP_NAME: str = os.getenv("ADMIN_BOOTSTRAP_NAME", "Administrator")

    # Document upload configurations
    UPLOAD_DIR: Path = BASE_DIR / "uploads"
    MAX_UPLOAD_SIZE_BYTES: int = 10 * 1024 * 1024  # 10 MB
    ALLOWED_EXTENSIONS: tuple[str, ...] = (".pdf", ".docx")

    # AI Assistant & RAG Provider configurations
    AI_PROVIDER: str = os.getenv("AI_PROVIDER", "openai").lower()
    AI_API_KEY: str = os.getenv("AI_API_KEY", "").strip()
    AI_MODEL: str = os.getenv("AI_MODEL", "gpt-4o-mini")
    AI_API_BASE_URL: str = os.getenv("AI_API_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    AI_TIMEOUT_SECONDS: int = int(os.getenv("AI_TIMEOUT_SECONDS", "30"))

    @property
    def is_ai_configured(self) -> bool:
        if self.AI_PROVIDER in ("mock", "test"):
            return True
        key = self.AI_API_KEY.strip()
        if not key:
            return False
        if any(
            placeholder in key.lower()
            for placeholder in ("your_api", "placeholder", "replace", "xxx")
        ):
            return False
        return True

    # Meta WhatsApp Business Cloud API configurations
    WHATSAPP_ENABLED: bool = os.getenv("WHATSAPP_ENABLED", "False").lower() in ("true", "1", "t")
    WHATSAPP_API_VERSION: str = os.getenv("WHATSAPP_API_VERSION", "v21.0")
    WHATSAPP_BUSINESS_ACCOUNT_ID: str = os.getenv("WHATSAPP_BUSINESS_ACCOUNT_ID", "").strip()
    WHATSAPP_PHONE_NUMBER_ID: str = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    WHATSAPP_ACCESS_TOKEN: str = os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip()
    WHATSAPP_APP_SECRET: str = os.getenv("WHATSAPP_APP_SECRET", "").strip()
    WHATSAPP_VERIFY_TOKEN: str = os.getenv("WHATSAPP_VERIFY_TOKEN", "").strip()
    WHATSAPP_WEBHOOK_URL: str = os.getenv("WHATSAPP_WEBHOOK_URL", "http://localhost:8001/api/whatsapp/webhook").strip()
    REMINDER_EXPIRATION_HOURS: int = int(os.getenv("REMINDER_EXPIRATION_HOURS", "24"))

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() in ("production", "prod")

    @property
    def is_whatsapp_configured(self) -> bool:
        if not (self.WHATSAPP_PHONE_NUMBER_ID and self.WHATSAPP_ACCESS_TOKEN and self.WHATSAPP_APP_SECRET):
            return False

        phone_id = self.WHATSAPP_PHONE_NUMBER_ID.strip()
        token = self.WHATSAPP_ACCESS_TOKEN.strip()
        secret = self.WHATSAPP_APP_SECRET.strip()

        # Reject common placeholder strings from documentation and .env.example
        if any(p in phone_id.lower() for p in ("your_meta", "placeholder", "xxx")):
            return False
        if any(p in token.lower() for p in ("your_meta", "placeholder", "eaab...")):
            return False
        if any(p in secret.lower() for p in ("your_meta", "placeholder", "secret")):
            return False

        # Meta Phone Number IDs are purely numeric string identifiers
        if not phone_id.isdigit():
            return False

        return True


settings = Settings()
settings.JWT_SECRET_KEY = _resolve_jwt_secret_key(
    settings.ENVIRONMENT,
    settings.JWT_SECRET_KEY,
)

