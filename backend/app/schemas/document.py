from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field, computed_field


def format_file_size(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    elif size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    else:
        return f"{size_bytes / (1024 * 1024):.1f} MB"


class DocumentResponse(BaseModel):
    id: int
    original_filename: str = Field(..., description="Original client filename")
    content_type: str = Field(..., description="MIME type of the file")
    file_size: int = Field(..., description="Size in bytes")
    document_type: str = Field(..., description="Category: Court filing, Contract, Pleading, Evidence, Working document, Other")
    description: Optional[str] = None
    uploaded_at: datetime
    case_id: Optional[int] = None
    client_id: Optional[str] = None
    case_number: Optional[str] = None
    case_title: Optional[str] = None
    client_name: Optional[str] = None
    download_url: str

    model_config = ConfigDict(from_attributes=True)

    # Frontend compatibility computed properties matching demoData.ts
    @computed_field
    def name(self) -> str:
        return self.original_filename

    @computed_field
    def case(self) -> str:
        return self.case_title or "Unassigned"

    @computed_field
    def caseId(self) -> str:
        return self.case_number or ""

    @computed_field
    def type(self) -> str:
        ext = self.original_filename.split(".")[-1].upper() if "." in self.original_filename else "FILE"
        return ext

    @computed_field
    def category(self) -> str:
        return self.document_type

    @computed_field
    def size(self) -> str:
        return format_file_size(self.file_size)

    @computed_field
    def modified(self) -> str:
        return self.uploaded_at.strftime("%b %d, %Y")

