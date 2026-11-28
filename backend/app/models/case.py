from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Case(Base):
    __tablename__ = "cases"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    case_number = Column(String(100), unique=True, nullable=False, index=True)
    title = Column(String(300), nullable=False, index=True)
    client_id = Column(
        String(50),
        ForeignKey("clients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    case_type = Column(String(100), nullable=False, default="Litigation")
    court_name = Column(String(300), nullable=True)
    status = Column(String(50), nullable=False, default="Active")
    priority = Column(String(50), nullable=False, default="Medium")
    assigned_lawyer = Column(String(200), nullable=False, default="Alex Morgan")
    filing_date = Column(String(50), nullable=True)
    next_hearing_date = Column(String(50), nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(
        DateTime,
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )

    # Relationship to client
    client = relationship("Client", back_populates="cases", lazy="selectin")

    # Relationship to tasks
    tasks = relationship(
        "Task",
        back_populates="case",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    # Relationship to documents
    documents = relationship(
        "Document",
        back_populates="case",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    # Relationship to AI conversations
    conversations = relationship(
        "Conversation",
        back_populates="case",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    __table_args__ = (
        Index("ix_cases_status_priority", "status", "priority"),
        Index("ix_cases_client_id_status", "client_id", "status"),
    )

    def __repr__(self) -> str:
        return f"<Case(id={self.id}, case_number={self.case_number}, title={self.title})>"
