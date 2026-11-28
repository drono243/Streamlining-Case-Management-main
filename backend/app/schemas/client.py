from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class ClientBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=200, description="Client or company name")
    contact: Optional[str] = Field(None, max_length=200, description="Primary contact person")
    email: Optional[str] = Field(None, description="Contact email address")
    phone: Optional[str] = Field(None, max_length=50, description="Phone number")
    address: Optional[str] = Field(None, max_length=500, description="Physical/postal address")
    status: str = Field("Active", description="Client status: Active or Inactive")


class ClientCreate(ClientBase):
    id: Optional[str] = Field(
        None,
        description="Optional client ID (e.g. CL-001). Auto-generated if omitted.",
    )


class ClientUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    contact: Optional[str] = Field(None, max_length=200)
    email: Optional[str] = None
    phone: Optional[str] = Field(None, max_length=50)
    address: Optional[str] = Field(None, max_length=500)
    status: Optional[str] = None


class ClientCaseSummary(BaseModel):
    id: int
    case_number: str
    title: str
    status: str
    priority: str
    case_type: str
    next_hearing_date: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ClientResponse(ClientBase):
    id: str
    created_at: datetime
    matters_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class ClientDetailResponse(ClientResponse):
    cases: list[ClientCaseSummary] = []

    model_config = ConfigDict(from_attributes=True)

