from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field, computed_field


class CaseBase(BaseModel):
    case_number: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Unique case number identifier (e.g. CM-2026-041)",
    )
    title: str = Field(..., min_length=1, max_length=300, description="Case docket title")
    client_id: str = Field(..., description="Referenced client ID (e.g. CL-001)")
    case_type: str = Field(
        "Litigation",
        description="Type: Corporate, Litigation, Employment, Real Estate, IP",
    )
    court_name: Optional[str] = Field(None, max_length=300, description="Court name/jurisdiction")
    status: str = Field("Active", description="Status: Active, Pending, Closed")
    priority: str = Field("Medium", description="Priority: High, Medium, Low")
    assigned_lawyer: str = Field(
        "Alex Morgan",
        max_length=200,
        description="Lead assigned attorney",
    )
    filing_date: Optional[str] = Field(None, description="ISO filing date YYYY-MM-DD")
    next_hearing_date: Optional[str] = Field(
        None,
        description="ISO next hearing date YYYY-MM-DD or null",
    )
    description: Optional[str] = Field(None, description="Case narrative or summary")


class CaseCreate(CaseBase):
    pass


class CaseUpdate(BaseModel):
    case_number: Optional[str] = Field(None, min_length=1, max_length=100)
    title: Optional[str] = Field(None, min_length=1, max_length=300)
    client_id: Optional[str] = None
    case_type: Optional[str] = None
    court_name: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    assigned_lawyer: Optional[str] = None
    filing_date: Optional[str] = None
    next_hearing_date: Optional[str] = None
    description: Optional[str] = None


class CaseResponse(CaseBase):
    id: int
    created_at: datetime
    updated_at: datetime
    client_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

    # Frontend compatibility computed fields matching demoData.ts properties
    @computed_field
    def court(self) -> Optional[str]:
        return self.court_name

    @computed_field
    def type(self) -> str:
        return self.case_type

    @computed_field
    def attorney(self) -> str:
        return self.assigned_lawyer

    @computed_field
    def nextHearing(self) -> Optional[str]:
        return self.next_hearing_date

    @computed_field
    def filingDate(self) -> Optional[str]:
        return self.filing_date

    @computed_field
    def client(self) -> Optional[str]:
        return self.client_name

