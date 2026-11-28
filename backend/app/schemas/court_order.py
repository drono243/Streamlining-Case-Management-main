from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


FindingStatus = Literal["found", "uncertain", "not_found"]


class CourtOrderFinding(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: str | None = None
    status: FindingStatus
    page_numbers: list[int] = Field(default_factory=list)
    verified: bool = False

    @model_validator(mode="after")
    def validate_finding(self):
        if self.status == "not_found" and self.value:
            raise ValueError("A not_found finding cannot contain a value.")
        if self.status == "found" and not self.value:
            raise ValueError("A found finding must contain a value.")
        if any(page < 1 for page in self.page_numbers):
            raise ValueError("Page numbers must be positive.")
        return self


class CourtOrderAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    case_number: CourtOrderFinding
    court_name: CourtOrderFinding
    court_location: CourtOrderFinding
    petitioner_name: CourtOrderFinding
    respondent_name: CourtOrderFinding
    judge_name: CourtOrderFinding
    order_date: CourtOrderFinding
    next_hearing_date: CourtOrderFinding
    hearing_purpose: CourtOrderFinding
    important_instructions: list[CourtOrderFinding] = Field(default_factory=list)
    lawyer_action_items: list[CourtOrderFinding] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class CourtOrderAnalyzeRequest(BaseModel):
    document_id: int = Field(gt=0)
    case_id: int = Field(gt=0)


class CourtOrderAnalyzeResponse(BaseModel):
    document_id: int
    case_id: int
    document_name: str
    page_count: int
    analysis: CourtOrderAnalysis
    is_mock: bool
    disclaimer: str


class CourtOrderApprovalRequest(BaseModel):
    case_id: int = Field(gt=0)
    analysis: CourtOrderAnalysis
    lawyer_confirmed: bool
    confirm_next_hearing_date: bool = False
    verified_next_hearing_date: date | None = None


class CourtOrderApprovalResponse(BaseModel):
    analysis_id: int
    document_id: int
    case_id: int
    next_hearing_date_updated: bool
    message: str
    disclaimer: str
