"""Meta WhatsApp Business Cloud API Client Service.

Provides:
- Webhook HMAC-SHA256 signature verification over raw request body
- Freeform text sending (restricted to active 24h customer care window)
- Meta pre-approved template message dispatch
- Graph API error, timeout, and response handling
- Safe mock dispatch for offline testing and development
"""

import hmac
import hashlib
import logging
import re
import uuid
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

META_GRAPH_BASE_URL = "https://graph.facebook.com"

# Meta Graph API error codes that are non-recoverable and should never be retried
PERMANENT_META_ERROR_CODES = {
    100,     # Invalid parameter
    131030,  # Recipient phone number not in WhatsApp
    131051,  # Unsupported message type
    131052,  # Media download error
    131053,  # Media upload error
    132000,  # Template does not exist
    132001,  # Template paused
    132005,  # Parameter count mismatch
    132012,  # Variable param length exceeded
    133010,  # Phone number deregistered
    190,     # Access token expired / invalid
    200,     # Permissions error
}


def normalize_phone_number(phone: str) -> str:
    """Normalizes any phone string to clean E.164-like digits only.
    E.g., '+1 (415) 555-0182' -> '14155550182'.
    """
    cleaned = re.sub(r"[^\d]", "", phone.strip())
    return cleaned


def verify_webhook_signature(raw_body: bytes, signature_header: Optional[str]) -> bool:
    """Verifies the X-Hub-Signature-256 header sent by Meta webhooks.
    Header format: 'sha256=<hex_digest>'
    """
    if not settings.WHATSAPP_APP_SECRET:
        logger.warning("WHATSAPP_APP_SECRET is not configured; failing signature check.")
        return False

    if not signature_header or not signature_header.startswith("sha256="):
        logger.warning("Missing or malformed X-Hub-Signature-256 header.")
        return False

    expected_signature = signature_header[7:].strip()
    mac = hmac.new(
        settings.WHATSAPP_APP_SECRET.encode("utf-8"),
        msg=raw_body,
        digestmod=hashlib.sha256,
    )
    computed_signature = mac.hexdigest()

    # Constant-time comparison to prevent timing attacks
    return hmac.compare_digest(computed_signature, expected_signature)


class WhatsAppClient:
    def __init__(self):
        self.api_version = settings.WHATSAPP_API_VERSION
        self.phone_number_id = settings.WHATSAPP_PHONE_NUMBER_ID
        self.access_token = settings.WHATSAPP_ACCESS_TOKEN
        self.base_url = f"{META_GRAPH_BASE_URL}/{self.api_version}"

    @property
    def is_configured(self) -> bool:
        return settings.is_whatsapp_configured

    def test_connection(self) -> Dict[str, Any]:
        """Tests Graph API connectivity with the configured phone number ID."""
        if not self.is_configured:
            return {
                "success": False,
                "message": "WhatsApp Business Cloud API is not configured or contains placeholder credentials. Set valid WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, and WHATSAPP_APP_SECRET in backend/.env.",
            }

        url = f"{self.base_url}/{self.phone_number_id}"
        headers = {"Authorization": f"Bearer {self.access_token}"}

        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url, headers=headers)
                if resp.status_code == 200:
                    data = resp.json()
                    return {
                        "success": True,
                        "phone_number_id": self.phone_number_id,
                        "display_phone_number": data.get("display_phone_number"),
                        "verified_name": data.get("verified_name"),
                        "quality_rating": data.get("quality_rating"),
                    }
                else:
                    return {
                        "success": False,
                        "status_code": resp.status_code,
                        "message": resp.text[:300],
                    }
        except Exception as e:
            logger.exception("Error connecting to Meta WhatsApp Cloud API")
            return {"success": False, "message": str(e)}

    def send_text_message(self, recipient_phone: str, text: str) -> Dict[str, Any]:
        """Sends a freeform text message.
        NOTE: Must only be called if the recipient's 24-hour customer window is active!
        """
        to_number = normalize_phone_number(recipient_phone)

        # In production, mock mode must NEVER run
        if settings.is_production and not self.is_configured:
            return {
                "success": False,
                "message": "Meta WhatsApp Cloud API credentials are not configured in production environment.",
                "is_permanent": True,
                "error_code": "PROD_UNCONFIGURED",
            }

        if not self.is_configured:
            # Explicit local development / test mock simulation
            wamid = f"wamid.mock_{uuid.uuid4().hex}"
            logger.info(f"[MOCK WHATSAPP] Simulated outbound text to {to_number}: '{text[:60]}...' -> {wamid}")
            return {
                "success": True,
                "wamid": wamid,
                "status": "mock_sent",
                "mock": True,
            }

        url = f"{self.base_url}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "text",
            "text": {"preview_url": False, "body": text},
        }

        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(url, headers=headers, json=payload)
                if resp.status_code in (200, 201):
                    data = resp.json()
                    wamid = data.get("messages", [{}])[0].get("id")
                    return {
                        "success": True,
                        "wamid": wamid,
                        "status": "sent",
                        "raw_response": data,
                    }
                else:
                    try:
                        error_data = resp.json().get("error", {})
                        err_msg = error_data.get("message", resp.text[:300])
                        error_code = error_data.get("code")
                    except Exception:
                        error_data = {}
                        err_msg = resp.text[:300] or f"HTTP {resp.status_code}"
                        error_code = None

                    is_perm = (error_code in PERMANENT_META_ERROR_CODES) or (resp.status_code in (400, 401, 403, 404, 422))
                    logger.error(f"Meta Cloud API text send failed ({resp.status_code}): {err_msg} (permanent={is_perm})")
                    return {
                        "success": False,
                        "status_code": resp.status_code,
                        "message": err_msg,
                        "error_code": error_code,
                        "is_permanent": is_perm,
                    }
        except Exception as e:
            logger.exception("Exception sending WhatsApp text message")
            return {"success": False, "message": str(e), "is_permanent": False}

    def send_template_message(
        self,
        recipient_phone: str,
        template_name: str,
        language_code: str = "en_US",
        body_parameters: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Sends an approved Meta WhatsApp template message (allowed anytime)."""
        to_number = normalize_phone_number(recipient_phone)

        # In production, mock mode must NEVER run
        if settings.is_production and not self.is_configured:
            return {
                "success": False,
                "message": "Meta WhatsApp Cloud API credentials are not configured in production environment.",
                "is_permanent": True,
                "error_code": "PROD_UNCONFIGURED",
            }

        if not self.is_configured:
            # Explicit local development / test mock simulation
            wamid = f"wamid.mock_tpl_{uuid.uuid4().hex}"
            logger.info(f"[MOCK WHATSAPP] Simulated outbound template '{template_name}' to {to_number} -> {wamid}")
            return {
                "success": True,
                "wamid": wamid,
                "status": "mock_sent",
                "mock": True,
            }

        url = f"{self.base_url}/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }

        template_payload: Dict[str, Any] = {
            "name": template_name,
            "language": {"code": language_code},
        }

        if body_parameters:
            template_payload["components"] = [
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": str(param)} for param in body_parameters
                    ],
                }
            ]

        payload = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_number,
            "type": "template",
            "template": template_payload,
        }

        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(url, headers=headers, json=payload)
                if resp.status_code in (200, 201):
                    data = resp.json()
                    wamid = data.get("messages", [{}])[0].get("id")
                    return {
                        "success": True,
                        "wamid": wamid,
                        "status": "sent",
                        "raw_response": data,
                    }
                else:
                    try:
                        error_data = resp.json().get("error", {})
                        err_msg = error_data.get("message", resp.text[:300])
                        error_code = error_data.get("code")
                    except Exception:
                        error_data = {}
                        err_msg = resp.text[:300] or f"HTTP {resp.status_code}"
                        error_code = None

                    is_perm = (error_code in PERMANENT_META_ERROR_CODES) or (resp.status_code in (400, 401, 403, 404, 422))
                    logger.error(f"Meta Cloud API template send failed ({resp.status_code}): {err_msg} (permanent={is_perm})")
                    return {
                        "success": False,
                        "status_code": resp.status_code,
                        "message": err_msg,
                        "error_code": error_code,
                        "is_permanent": is_perm,
                    }
        except Exception as e:
            logger.exception("Exception sending WhatsApp template message")
            return {"success": False, "message": str(e), "is_permanent": False}


whatsapp_client = WhatsAppClient()
