"""Pydantic schemas for WhatsApp Business API and Scheduled Reminders."""

from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel, Field, ConfigDict


class WhatsAppConfigStatus(BaseModel):
    enabled: bool
    configured: bool
    api_version: str
    phone_number_id: Optional[str] = None
    business_account_id: Optional[str] = None
    webhook_url: str
    message: str = ""


class SendMessageRequest(BaseModel):
    contact_id: Optional[int] = None
    phone_number: Optional[str] = None
    case_id: Optional[int] = None
    message_type: str = Field(default="text")  # text | template
    content: str = Field(..., min_length=1, max_length=4096)
    template_name: Optional[str] = None
    template_parameters: Optional[List[str]] = None


class WhatsAppMessageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    wamid: Optional[str] = None
    contact_id: int
    case_id: Optional[int] = None
    direction: str
    message_type: str
    content: str
    template_name: Optional[str] = None
    status: str
    error_message: Optional[str] = None
    timestamp: datetime
    delivered_at: Optional[datetime] = None
    read_at: Optional[datetime] = None


class WhatsAppContactResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    phone_number: str
    display_name: Optional[str] = None
    client_id: Optional[str] = None
    client_name: Optional[str] = None
    opt_in_status: bool
    opt_in_timestamp: datetime
    opt_out_timestamp: Optional[datetime] = None
    is_within_24h_window: bool
    last_incoming_at: Optional[datetime] = None
    unread_count: int = 0
    last_message: Optional[str] = None
    last_message_time: Optional[datetime] = None


class ReminderCreate(BaseModel):
    case_id: int
    client_id: str
    task_id: Optional[int] = None
    reminder_type: str = Field(default="Upcoming hearing")
    scheduled_for: datetime
    message_text: str = Field(..., min_length=5, max_length=2000)
    template_key: Optional[str] = "hearing"


class ReminderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    case_id: int
    case_number: Optional[str] = None
    case_title: Optional[str] = None
    client_id: str
    client_name: Optional[str] = None
    client_phone: Optional[str] = None
    task_id: Optional[int] = None
    reminder_type: str
    scheduled_for: datetime
    channel: str
    status: str
    message_text: str
    template_key: Optional[str] = None
    retry_count: int
    last_error: Optional[str] = None
    sent_at: Optional[datetime] = None
    created_at: datetime

