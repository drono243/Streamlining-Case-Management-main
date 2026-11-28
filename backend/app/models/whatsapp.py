"""SQLAlchemy models for WhatsApp Business Cloud API Integration."""

from datetime import datetime, timezone
from enum import Enum
from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utc_now():
    return datetime.now(timezone.utc)


class MessageDirection(str, Enum):
    INBOUND = "inbound"
    OUTBOUND = "outbound"


class MessageStatus(str, Enum):
    PENDING = "pending"
    SENT = "sent"
    MOCK_SENT = "mock_sent"
    DELIVERED = "delivered"
    READ = "read"
    FAILED = "failed"


class ReminderStatus(str, Enum):
    SCHEDULED = "Scheduled"
    PROCESSING = "Processing"
    SENT = "Sent"
    SIMULATED = "Simulated"
    FAILED = "Failed"
    CANCELLED = "Cancelled"
    EXPIRED = "Expired"
    NEEDS_RECONCILIATION = "Needs Reconciliation"


class WhatsAppContact(Base):
    __tablename__ = "whatsapp_contacts"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    phone_number = Column(String(50), unique=True, nullable=False, index=True)  # E.164 normalized
    wa_id = Column(String(50), unique=True, nullable=True, index=True)  # Meta WhatsApp ID
    display_name = Column(String(150), nullable=True)

    # Opt-in and consent tracking
    opt_in_status = Column(Boolean, default=True, nullable=False)
    opt_in_source = Column(String(100), default="User Signup / Intake", nullable=False)
    opt_in_timestamp = Column(DateTime, default=utc_now, nullable=False)
    opt_out_timestamp = Column(DateTime, nullable=True)

    # 24-hour Customer Care window tracking
    last_incoming_at = Column(DateTime, nullable=True)

    # Optional link to verified Client
    client_id = Column(
        String(50),
        ForeignKey("clients.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    # Relationships
    client = relationship("Client", lazy="selectin")
    messages = relationship(
        "WhatsAppMessage",
        back_populates="contact",
        cascade="all, delete-orphan",
        order_by="WhatsAppMessage.timestamp.asc()",
        lazy="selectin",
    )

    __table_args__ = (
        Index("ix_wa_contact_client_optin", "client_id", "opt_in_status"),
    )

    def is_within_24h_window(self) -> bool:
        """Determines if the recipient has sent an incoming message within the last 24 hours."""
        if not self.last_incoming_at:
            return False
        # Calculate time delta
        now = datetime.now(timezone.utc)
        last = self.last_incoming_at
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        delta = now - last
        return delta.total_seconds() < 86400  # 24 hours in seconds


class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    wamid = Column(String(150), unique=True, nullable=True, index=True)  # Meta wamid for idempotency
    contact_id = Column(
        Integer,
        ForeignKey("whatsapp_contacts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    case_id = Column(
        Integer,
        ForeignKey("cases.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    direction = Column(String(20), nullable=False)  # inbound | outbound
    message_type = Column(String(50), default="text", nullable=False)  # text, template
    content = Column(Text, nullable=False)
    template_name = Column(String(100), nullable=True)
    status = Column(String(30), default=MessageStatus.PENDING.value, nullable=False)
    error_message = Column(Text, nullable=True)

    timestamp = Column(DateTime, default=utc_now, nullable=False)
    delivered_at = Column(DateTime, nullable=True)
    read_at = Column(DateTime, nullable=True)

    contact = relationship("WhatsAppContact", back_populates="messages", lazy="selectin")
    case = relationship("Case", lazy="selectin")
    user = relationship("User", lazy="selectin")

    __table_args__ = (
        Index("ix_wa_messages_contact_status", "contact_id", "status"),
        Index("ix_wa_messages_case", "case_id"),
    )


class ScheduledReminder(Base):
    __tablename__ = "scheduled_reminders"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    case_id = Column(
        Integer,
        ForeignKey("cases.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    client_id = Column(
        String(50),
        ForeignKey("clients.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    task_id = Column(
        Integer,
        ForeignKey("tasks.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    reminder_type = Column(String(50), default="Upcoming hearing", nullable=False)
    scheduled_for = Column(DateTime, nullable=False, index=True)
    channel = Column(String(30), default="WhatsApp", nullable=False)
    status = Column(String(30), default=ReminderStatus.SCHEDULED.value, nullable=False, index=True)

    message_text = Column(Text, nullable=False)
    template_key = Column(String(50), nullable=True)

    # Worker execution, lease, and retry telemetry
    claimed_at = Column(DateTime, nullable=True)
    worker_id = Column(String(100), nullable=True)
    retry_count = Column(Integer, default=0, nullable=False)
    max_retries = Column(Integer, default=3, nullable=False)
    last_error = Column(Text, nullable=True)
    sent_at = Column(DateTime, nullable=True)

    # Linked sent WhatsApp message record
    message_id = Column(
        Integer,
        ForeignKey("whatsapp_messages.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    case = relationship("Case", lazy="selectin")
    client = relationship("Client", lazy="selectin")
    task = relationship("Task", lazy="selectin")
    sent_message = relationship("WhatsAppMessage", lazy="selectin")

    __table_args__ = (
        Index("ix_reminders_status_scheduled", "status", "scheduled_for"),
    )


class WebhookEventLog(Base):
    """Stores processed Meta webhook event IDs to guarantee idempotency."""
    __tablename__ = "webhook_event_logs"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    event_id = Column(String(150), unique=True, nullable=False, index=True)  # wamid or status wamid
    event_type = Column(String(50), nullable=False)  # message, status
    processed_at = Column(DateTime, default=utc_now, nullable=False)

