from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, func

from app.database import get_db
from app.models.client import Client
from app.models.case import Case
from app.models.user import User, UserRole
from app.auth import (
    get_current_user,
    require_lawyer_or_admin,
    check_client_access,
)
from app.schemas.client import (
    ClientCreate,
    ClientUpdate,
    ClientResponse,
    ClientDetailResponse,
)

router = APIRouter(prefix="/clients", tags=["Clients"])


def _generate_client_id(db: Session) -> str:
    """Generate next sequential client ID (e.g. CL-007)."""
    count = db.query(func.count(Client.id)).scalar() or 0
    candidate = f"CL-{String(count + 1).zfill(3)}" if False else f"CL-{str(count + 1).zfill(3)}"
    # Verify candidate uniqueness
    while db.query(Client).filter(Client.id == candidate).first():
        count += 1
        candidate = f"CL-{str(count + 1).zfill(3)}"
    return candidate


@router.get("", response_model=list[ClientResponse])
def list_clients(
    q: Optional[str] = Query(None, description="Search by name, contact, email, or phone"),
    status: Optional[str] = Query(None, description="Filter by status (Active, Inactive, All)"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve all clients with optional search, status filter, and matters count."""
    query = db.query(Client)

    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                Client.name.ilike(term),
                Client.contact.ilike(term),
                Client.email.ilike(term),
                Client.phone.ilike(term),
                Client.id.ilike(term),
            )
        )

    if status and status != "All":
        query = query.filter(Client.status == status)

    clients = query.order_by(Client.id.asc()).offset(skip).limit(limit).all()

    # Populate matters_count for each client
    result = []
    for client in clients:
        data = ClientResponse(
            id=client.id,
            name=client.name,
            contact=client.contact,
            email=client.email,
            phone=client.phone,
            address=client.address,
            status=client.status,
            created_at=client.created_at,
            matters_count=len(client.cases),
        )
        result.append(data)

    return result


@router.get("/{client_id}", response_model=ClientDetailResponse)
def get_client(
    client_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve a single client by ID with nested case associations."""
    client = db.query(Client).filter(Client.id == client_id).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID '{client_id}' not found",
        )

    return ClientDetailResponse(
        id=client.id,
        name=client.name,
        contact=client.contact,
        email=client.email,
        phone=client.phone,
        address=client.address,
        status=client.status,
        created_at=client.created_at,
        matters_count=len(client.cases),
        cases=[
            {
                "id": c.id,
                "case_number": c.case_number,
                "title": c.title,
                "status": c.status,
                "priority": c.priority,
                "case_type": c.case_type,
                "next_hearing_date": c.next_hearing_date,
            }
            for c in client.cases
        ],
    )


@router.post("", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
def create_client(
    payload: ClientCreate,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Create a new client with uniqueness checks and auto-generated ID if omitted."""
    client_id = payload.id.strip() if payload.id and payload.id.strip() else _generate_client_id(db)

    # Check for existing ID
    existing = db.query(Client).filter(Client.id == client_id).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Client ID '{client_id}' is already registered",
        )

    new_client = Client(
        id=client_id,
        name=payload.name.strip(),
        contact=payload.contact.strip() if payload.contact else payload.name.strip(),
        email=payload.email.strip() if payload.email else None,
        phone=payload.phone.strip() if payload.phone else None,
        address=payload.address.strip() if payload.address else None,
        status=payload.status or "Active",
    )

    db.add(new_client)
    db.commit()
    db.refresh(new_client)

    return ClientResponse(
        id=new_client.id,
        name=new_client.name,
        contact=new_client.contact,
        email=new_client.email,
        phone=new_client.phone,
        address=new_client.address,
        status=new_client.status,
        created_at=new_client.created_at,
        matters_count=0,
    )


@router.put("/{client_id}", response_model=ClientResponse)
def update_client(
    client_id: str,
    payload: ClientUpdate,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Update existing client information."""
    client = db.query(Client).filter(Client.id == client_id).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID '{client_id}' not found",
        )
    if not check_client_access(client, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to update this client.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(client, key, value)

    db.commit()
    db.refresh(client)

    return ClientResponse(
        id=client.id,
        name=client.name,
        contact=client.contact,
        email=client.email,
        phone=client.phone,
        address=client.address,
        status=client.status,
        created_at=client.created_at,
        matters_count=len(client.cases),
    )


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: str,
    current_user: User = Depends(require_lawyer_or_admin),
    db: Session = Depends(get_db),
):
    """Delete a client and cascade-delete all associated cases."""
    client = db.query(Client).filter(Client.id == client_id).first()
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID '{client_id}' not found",
        )
    if not check_client_access(client, current_user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to delete this client.",
        )

    db.delete(client)
    db.commit()
    return None

