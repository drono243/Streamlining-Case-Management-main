import logging
from datetime import datetime, timezone, timedelta
from typing import Optional
import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.user import User, UserRole

logger = logging.getLogger(__name__)
security = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Hashes a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a signed JWT access token."""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "iat": datetime.now(timezone.utc)})
    encoded_jwt = jwt.encode(
        to_encode,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    return encoded_jwt


def decode_access_token(token: str) -> dict:
    """Decodes and validates a JWT token."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has expired. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """Extracts and verifies the current authenticated user from Bearer token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or deleted.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Dependency that ensures the authenticated user is an Admin."""
    if current_user.role != UserRole.ADMIN.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return current_user


def require_lawyer_or_admin(current_user: User = Depends(get_current_user)) -> User:
    """Dependency that ensures the authenticated user is either a Lawyer or Admin."""
    if current_user.role not in (UserRole.ADMIN.value, UserRole.LAWYER.value):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Lawyer or Administrator privileges required.",
        )
    return current_user


def check_case_access(case, user: User, db: Optional[Session] = None) -> bool:
    """Checks whether the user has authorization to view or edit this case.
    Admin: Full access to all firm cases.
    Lawyer: Access restricted to cases where assigned as the attorney.
    Staff: Permitted only if assigned to tasks on this case.
    """
    if user.role == UserRole.ADMIN.value:
        return True

    # Lawyer check
    if user.role == UserRole.LAWYER.value:
        if case.assigned_lawyer and user.full_name.strip().lower() in case.assigned_lawyer.strip().lower():
            return True
        return False

    # Staff check
    if user.role == UserRole.STAFF.value:
        if case.assigned_lawyer and user.full_name.strip().lower() in case.assigned_lawyer.strip().lower():
            return True
        if db:
            from app.models.task import Task
            has_task = (
                db.query(Task)
                .filter(
                    Task.case_id == case.id,
                    Task.assigned_to.ilike(f"%{user.full_name}%"),
                )
                .first()
                is not None
            )
            return has_task
        return False

    return False


def check_client_access(client, user: User, db: Session) -> bool:
    """Allows a non-admin to manage a client only when all linked matters are accessible."""
    if user.role == UserRole.ADMIN.value:
        return True

    cases = client.cases
    return bool(cases) and all(check_case_access(case, user, db) for case in cases)


def check_task_access(task, user: User, db: Session) -> bool:
    """Checks access to a task through its matter, client, or explicit assignee."""
    if user.role == UserRole.ADMIN.value:
        return True
    if task.case:
        return check_case_access(task.case, user, db)
    if task.client:
        return check_client_access(task.client, user, db)
    return bool(
        task.assigned_to
        and user.full_name.strip().lower() in task.assigned_to.strip().lower()
    )

