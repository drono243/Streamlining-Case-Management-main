from datetime import datetime
from typing import Optional, Union
from pydantic import BaseModel, ConfigDict, Field, computed_field


def format_due_date(date_str: Optional[str]) -> str:
    """Formats YYYY-MM-DD into 'Nov 12, 2026'."""
    if not date_str:
        return ""
    try:
        parts = [int(p) for p in date_str.split("-")]
        if len(parts) == 3:
            dt = datetime(parts[0], parts[1], parts[2])
            return dt.strftime("%b %d, %Y")
    except Exception:
        pass
    return date_str


class TaskBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=300, description="Task headline / action title")
    description: Optional[str] = Field(None, description="Optional task notes or details")
    status: str = Field("Pending", description="Status: Pending, In Progress, Completed")
    priority: str = Field("Medium", description="Priority: Low, Medium, High")
    due_date: Optional[str] = Field(None, description="ISO due date YYYY-MM-DD")
    assigned_to: Optional[str] = Field("Alex Morgan", max_length=200, description="Assigned lawyer or staff")
    case_id: Optional[Union[int, str]] = Field(None, description="Linked case ID (int) or case_number (e.g. CM-2026-041)")
    client_id: Optional[str] = Field(None, description="Linked client ID (e.g. CL-001)")


class TaskCreate(TaskBase):
    pass


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=300)
    description: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    due_date: Optional[str] = None
    assigned_to: Optional[str] = None
    case_id: Optional[Union[int, str]] = None
    client_id: Optional[str] = None


class TaskResponse(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    status: str
    priority: str
    due_date: Optional[str] = None
    assigned_to: Optional[str] = None
    case_id: Optional[int] = None
    client_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    case_number: Optional[str] = None
    case_title: Optional[str] = None
    client_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)

    # Frontend compatibility computed properties matching demoData.ts
    @computed_field
    def case(self) -> str:
        return self.case_title or ""

    @computed_field
    def caseId(self) -> str:
        return self.case_number or (str(self.case_id) if self.case_id else "")

    @computed_field
    def assignee(self) -> str:
        return self.assigned_to or ""

    @computed_field
    def dueDate(self) -> str:
        return self.due_date or ""

    @computed_field
    def due(self) -> str:
        return format_due_date(self.due_date)

    @computed_field
    def done(self) -> bool:
        return self.status.strip().lower() == "completed"

    @computed_field
    def overdue(self) -> bool:
        if self.done or not self.due_date:
            return False
        today_str = datetime.now().strftime("%Y-%m-%d")
        return self.due_date < today_str

