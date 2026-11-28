from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    filename = Column(String(255), unique=True, nullable=False, index=True)  # Secure randomized disk name
    original_filename = Column(String(300), nullable=False, index=True)
    file_path = Column(String(1000), nullable=False)  # Internal filesystem path - never exposed in responses
    content_type = Column(String(100), nullable=False)
    file_size = Column(Integer, nullable=False)  # Size in bytes
    document_type = Column(String(100), nullable=False, default="Working document")
    description = Column(Text, nullable=True)
    uploaded_at = Column(DateTime, default=utc_now, nullable=False)

    # Optional relational links
    case_id = Column(
        Integer,
        ForeignKey("cases.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    client_id = Column(
        String(50),
        ForeignKey("clients.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    # Relationships
    case = relationship("Case", back_populates="documents", lazy="selectin")
    client = relationship("Client", back_populates="documents", lazy="selectin")
    chunks = relationship(
        "DocumentChunk",
        back_populates="document",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    __table_args__ = (
        Index("ix_documents_type_uploaded", "document_type", "uploaded_at"),
    )

    def __repr__(self) -> str:
        return f"<Document(id={self.id}, name='{self.original_filename}', type='{self.document_type}')>"

