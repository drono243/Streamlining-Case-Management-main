from datetime import datetime, timezone
from sqlalchemy import Column, String, DateTime
from sqlalchemy.orm import relationship
from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class Client(Base):
    __tablename__ = "clients"

    id = Column(String(50), primary_key=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    contact = Column(String(200), nullable=True)
    email = Column(String(255), nullable=True, index=True)
    phone = Column(String(50), nullable=True)
    address = Column(String(500), nullable=True)
    status = Column(String(50), nullable=False, default="Active")
    created_at = Column(DateTime, default=utc_now, nullable=False)

    # Relationships
    cases = relationship(
        "Case",
        back_populates="client",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    tasks = relationship(
        "Task",
        back_populates="client",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    documents = relationship(
        "Document",
        back_populates="client",
        cascade="all, delete-orphan",
        lazy="selectin",
    )

    def __repr__(self) -> str:
        return f"<Client(id={self.id}, name={self.name}, status={self.status})>"
