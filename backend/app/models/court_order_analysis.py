from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, Text

from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class CourtOrderAnalysisRecord(Base):
    __tablename__ = "court_order_analyses"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    document_id = Column(
        Integer,
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    case_id = Column(
        Integer,
        ForeignKey("cases.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    approved_by_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    analysis_json = Column(Text, nullable=False)
    approved_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    __table_args__ = (
        Index("ix_court_order_analyses_case_approved", "case_id", "approved_at"),
    )

    def __repr__(self) -> str:
        return (
            f"<CourtOrderAnalysisRecord(id={self.id}, document_id={self.document_id}, "
            f"case_id={self.case_id})>"
        )
