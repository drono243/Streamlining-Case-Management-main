from typing import Optional, Union
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, asc, nulls_last

from app.database import get_db
from app.models.task import Task
from app.models.case import Case
from app.models.client import Client
from app.models.user import User, UserRole
from app.auth import (
    get_current_user,
    require_lawyer_or_admin,
    check_case_access,
    check_client_access,
    check_task_access,
)
from app.schemas.task import TaskCreate, TaskUpdate, TaskResponse

router = APIRouter(prefix="/tasks", tags=["Tasks"])


def _resolve_case(case_identifier: Optional[Union[int, str]], db: Session) -> Optional[Case]:
    """Finds a case by case_number string (e.g. 'CM-2026-041') or integer primary key."""
    if case_identifier is None:
        return None

    ident_str = str(case_identifier).strip()
    if not ident_str:
        return None

    # Lookup by case_number
    case = db.query(Case).filter(Case.case_number == ident_str).first()
    if case:
        return case

    # Lookup by primary key if numeric
    if ident_str.isdigit():
        case = db.query(Case).filter(Case.id == int(ident_str)).first()
        if case:
            return case

    return None


def _serialize_task(task: Task) -> TaskResponse:
    """Helper to convert ORM Task to TaskResponse with linked case and client metadata."""
    return TaskResponse(
        id=task.id,
        title=task.title,
        description=task.description,
        status=task.status,
        priority=task.priority,
        due_date=task.due_date,
        assigned_to=task.assigned_to,
        case_id=task.case_id,
        client_id=task.client_id,
        created_at=task.created_at,
        updated_at=task.updated_at,
        case_number=task.case.case_number if task.case else None,
        case_title=task.case.title if task.case else None,
        client_name=task.client.name if task.client else (task.case.client.name if task.case and task.case.client else None),
    )


@router.get("", response_model=list[TaskResponse])
def list_tasks(
    q: Optional[str] = Query(None, description="Search by title, description, assignee, case title/number, client name"),
    status: Optional[str] = Query(None, description="Filter by status (Pending, In Progress, Completed, Open, All)"),
    priority: Optional[str] = Query(None, description="Filter by priority (High, Medium, Low, All)"),
    case_id: Optional[str] = Query(None, description="Filter by linked case ID or case_number"),
    client_id: Optional[str] = Query(None, description="Filter by linked client ID"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieves legal workflow tasks with multi-field search and role-based record scoping."""
    query = db.query(Task).outerjoin(Case, Task.case_id == Case.id).outerjoin(Client, Task.client_id == Client.id)

    # Scoping for Staff: only view tasks assigned to them or unassigned in their cases
    if current_user.role == UserRole.STAFF.value:
        query = query.filter(Task.assigned_to.ilike(f"%{current_user.full_name}%"))

    # Search filter
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Task.title.ilike(term),
                Task.description.ilike(term),
                Task.assigned_to.ilike(term),
                Case.case_number.ilike(term),
                Case.title.ilike(term),
                Client.name.ilike(term),
            )
        )

    # Status filter
    if status and status.lower() != "all":
        status_clean = status.strip()
        if status_clean.lower() == "open":
            query = query.filter(Task.status.ilike("Pending") | Task.status.ilike("In Progress") | (Task.status != "Completed"))
        else:
            query = query.filter(Task.status.ilike(status_clean))

    # Priority filter
    if priority and priority.lower() != "all":
        query = query.filter(Task.priority.ilike(priority.strip()))

    # Case filter
    if case_id and case_id.strip():
        resolved = _resolve_case(case_id, db)
        if resolved:
            query = query.filter(Task.case_id == resolved.id)
        elif case_id.strip().isdigit():
            query = query.filter(Task.case_id == int(case_id.strip()))

    # Client filter
    if client_id and client_id.strip():
        query = query.filter(Task.client_id == client_id.strip())

    # Order by due_date ascending (nulls placed at end)
    query = query.order_by(nulls_last(asc(Task.due_date)), Task.id.desc())

    tasks = query.offset(skip).limit(limit).all()
    return [_serialize_task(t) for t in tasks]


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_task(
    payload: TaskCreate,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Creates a new legal task with optional case and client foreign keys."""
    resolved_case_id: Optional[int] = None
    resolved_client_id: Optional[str] = payload.client_id

    # Validate and resolve case link if specified
    if payload.case_id is not None and str(payload.case_id).strip():
        found_case = _resolve_case(payload.case_id, db)
        if not found_case:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Linked case '{payload.case_id}' does not exist.",
            )
        if not check_case_access(found_case, current_user, db):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to create tasks for this case.",
            )
        resolved_case_id = found_case.id
        if not resolved_client_id:
            resolved_client_id = found_case.client_id

    # Validate client link if specified
    if resolved_client_id:
        found_client = db.query(Client).filter(Client.id == resolved_client_id).first()
        if not found_client:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Linked client '{resolved_client_id}' does not exist.",
            )
        if not resolved_case_id and not check_client_access(found_client, current_user, db):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to create tasks for this client.",
            )

    # Normalize status: 'Open' becomes 'Pending'
    task_status = payload.status.strip()
    if task_status.lower() == "open":
        task_status = "Pending"

    task = Task(
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        status=task_status,
        priority=payload.priority.strip() if payload.priority else "Medium",
        due_date=payload.due_date.strip() if payload.due_date else None,
        assigned_to=payload.assigned_to.strip() if payload.assigned_to else "Alex Morgan",
        case_id=resolved_case_id,
        client_id=resolved_client_id,
    )
    db.add(task)
    db.commit()
    db.refresh(task)

    return _serialize_task(task)


@router.get("/{task_id}", response_model=TaskResponse)
def get_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetches a single task with authorization check."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task with ID {task_id} not found.",
        )

    # Scoping for Staff: only if assigned
    if current_user.role == UserRole.STAFF.value:
        if current_user.full_name.lower() not in (task.assigned_to or "").lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to access this task record.",
            )

    return _serialize_task(task)


@router.put("/{task_id}", response_model=TaskResponse)
def update_task(
    task_id: int,
    payload: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Updates an existing legal task."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task with ID {task_id} not found.",
        )

    if not check_task_access(task, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to edit this task.",
        )

    update_data = payload.model_dump(exclude_unset=True)

    # Handle case link update
    if "case_id" in update_data:
        raw_case = update_data.pop("case_id")
        if raw_case is None or str(raw_case).strip() == "":
            task.case_id = None
        else:
            found_case = _resolve_case(raw_case, db)
            if not found_case:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Linked case '{raw_case}' does not exist.",
                )
            if not check_case_access(found_case, current_user, db):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You are not authorized to link this task to that case.",
                )
            task.case_id = found_case.id
            if not task.client_id:
                task.client_id = found_case.client_id

    # Handle client link update
    if "client_id" in update_data:
        raw_client = update_data.pop("client_id")
        if raw_client is None or str(raw_client).strip() == "":
            task.client_id = None
        else:
            found_client = db.query(Client).filter(Client.id == raw_client).first()
            if not found_client:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Linked client '{raw_client}' does not exist.",
                )
            if not check_client_access(found_client, current_user, db):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You are not authorized to link this task to that client.",
                )
            task.client_id = found_client.id

    # Normalize status if present
    if "status" in update_data and update_data["status"]:
        st = update_data["status"].strip()
        if st.lower() == "open":
            st = "Pending"
        task.status = st
        del update_data["status"]

    for field, value in update_data.items():
        setattr(task, field, value)

    db.commit()
    db.refresh(task)
    return _serialize_task(task)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: int,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Permanently deletes a legal task from the database. Restricted to Lawyers and Admins."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task with ID {task_id} not found.",
        )
    if not check_task_access(task, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to delete this task.",
        )
    db.delete(task)
    db.commit()
    return None

