from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_

from app.database import get_db
from app.models.case import Case
from app.models.client import Client
from app.models.user import User, UserRole
from app.schemas.case import CaseCreate, CaseUpdate, CaseResponse
from app.auth import (
    get_current_user,
    require_lawyer_or_admin,
    check_case_access,
)

router = APIRouter(prefix="/cases", tags=["Cases"])


def _find_case_by_identifier(identifier: str, db: Session) -> Optional[Case]:
    """Finds a case by string case_number (e.g. 'CM-2026-041') or integer primary key."""
    # First attempt lookup by exact case_number
    case = db.query(Case).filter(Case.case_number == identifier).first()
    if case:
        return case

    # If numeric, attempt lookup by integer primary key
    if identifier.isdigit():
        case = db.query(Case).filter(Case.id == int(identifier)).first()
        if case:
            return case

    return None


def _serialize_case(case: Case) -> CaseResponse:
    """Helper to convert ORM Case to CaseResponse with populated client_name."""
    return CaseResponse(
        id=case.id,
        case_number=case.case_number,
        title=case.title,
        client_id=case.client_id,
        client_name=case.client.name if case.client else None,
        case_type=case.case_type,
        court_name=case.court_name,
        status=case.status,
        priority=case.priority,
        assigned_lawyer=case.assigned_lawyer,
        filing_date=case.filing_date,
        next_hearing_date=case.next_hearing_date,
        description=case.description,
        created_at=case.created_at,
        updated_at=case.updated_at,
    )


@router.get("", response_model=list[CaseResponse])
def list_cases(
    q: Optional[str] = Query(None, description="Search by title, number, lawyer, or court"),
    status: Optional[str] = Query(None, description="Filter by status (Active, Pending, Closed, All)"),
    case_type: Optional[str] = Query(None, description="Filter by type (Litigation, Corporate, etc.)"),
    priority: Optional[str] = Query(None, description="Filter by priority (High, Medium, Low, All)"),
    client_id: Optional[str] = Query(None, description="Filter by associated client ID"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve legal cases with multi-criteria filtering and role-based record scoping."""
    query = db.query(Case).join(Case.client)

    # Scoping: Staff role only sees cases where they are assigned to a task or assigned to the case
    if current_user.role == UserRole.STAFF.value:
        from app.models.task import Task
        staff_case_ids = [
            t.case_id for t in db.query(Task).filter(
                Task.assigned_to.ilike(f"%{current_user.full_name}%"),
                Task.case_id.isnot(None),
            ).all()
        ]
        query = query.filter(
            or_(
                Case.assigned_lawyer.ilike(f"%{current_user.full_name}%"),
                Case.id.in_(staff_case_ids) if staff_case_ids else False
            )
        )

    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Case.title.ilike(term),
                Case.case_number.ilike(term),
                Case.assigned_lawyer.ilike(term),
                Case.court_name.ilike(term),
                Case.description.ilike(term),
                Client.name.ilike(term),
            )
        )

    if status and status != "All":
        query = query.filter(Case.status == status)

    if case_type and case_type != "All":
        query = query.filter(Case.case_type == case_type)

    if priority and priority != "All":
        query = query.filter(Case.priority == priority)

    if client_id and client_id.strip():
        query = query.filter(Case.client_id == client_id.strip())

    cases = query.order_by(Case.id.asc()).offset(skip).limit(limit).all()
    return [_serialize_case(c) for c in cases]


@router.get("/{identifier}", response_model=CaseResponse)
def get_case(
    identifier: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve a single case with record-level authorization check."""
    case = _find_case_by_identifier(identifier, db)
    if not case:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Case with identifier '{identifier}' not found",
        )

    # Record-level authorization check for Staff
    if current_user.role == UserRole.STAFF.value:
        from app.models.task import Task
        is_assigned_lawyer = current_user.full_name.lower() in (case.assigned_lawyer or "").lower()
        has_task_in_case = db.query(Task).filter(
            Task.case_id == case.id,
            Task.assigned_to.ilike(f"%{current_user.full_name}%"),
        ).first() is not None

        if not (is_assigned_lawyer or has_task_in_case):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to access this case record.",
            )

    return _serialize_case(case)


@router.post("", response_model=CaseResponse, status_code=status.HTTP_201_CREATED)
def create_case(
    payload: CaseCreate,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Create a new legal case with foreign key verification and uniqueness checks."""
    # 1. Verify that referenced client exists
    client = db.query(Client).filter(Client.id == payload.client_id).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Referenced client ID '{payload.client_id}' does not exist",
        )

    # 2. Check for duplicate case_number
    existing_case = db.query(Case).filter(Case.case_number == payload.case_number.strip()).first()
    if existing_case:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Case number '{payload.case_number}' is already registered",
        )

    new_case = Case(
        case_number=payload.case_number.strip(),
        title=payload.title.strip(),
        client_id=payload.client_id.strip(),
        case_type=payload.case_type.strip(),
        court_name=payload.court_name.strip() if payload.court_name else None,
        status=payload.status or "Active",
        priority=payload.priority or "Medium",
        assigned_lawyer=payload.assigned_lawyer.strip(),
        filing_date=payload.filing_date.strip() if payload.filing_date else None,
        next_hearing_date=payload.next_hearing_date.strip() if payload.next_hearing_date else None,
        description=payload.description.strip() if payload.description else None,
    )

    db.add(new_case)
    db.commit()
    db.refresh(new_case)

    return _serialize_case(new_case)


@router.put("/{identifier}", response_model=CaseResponse)
def update_case(
    identifier: str,
    payload: CaseUpdate,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Update case fields by case_number or integer primary key. Restricted to Lawyers and Admins."""
    case = _find_case_by_identifier(identifier, db)
    if not case:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Case with identifier '{identifier}' not found",
        )
    if not check_case_access(case, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to update this case.",
        )

    update_data = payload.model_dump(exclude_unset=True)

    # If updating client_id, verify that target client exists
    if "client_id" in update_data and update_data["client_id"] != case.client_id:
        target_client = db.query(Client).filter(Client.id == update_data["client_id"]).first()
        if not target_client:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Client ID '{update_data['client_id']}' does not exist",
            )

    # If updating case_number, verify uniqueness
    if "case_number" in update_data and update_data["case_number"] != case.case_number:
        conflict = (
            db.query(Case)
            .filter(Case.case_number == update_data["case_number"], Case.id != case.id)
            .first()
        )
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Case number '{update_data['case_number']}' is already in use",
            )

    for field, value in update_data.items():
        setattr(case, field, value)

    db.commit()
    db.refresh(case)

    return _serialize_case(case)


@router.delete("/{identifier}", status_code=status.HTTP_204_NO_CONTENT)
def delete_case(
    identifier: str,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Delete a case by case_number or integer primary key. Restricted to Lawyers and Admins."""
    case = _find_case_by_identifier(identifier, db)
    if not case:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Case with identifier '{identifier}' not found",
        )
    if not check_case_access(case, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to delete this case.",
        )

    db.delete(case)
    db.commit()
    return None

