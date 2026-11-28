"""LLM API client supporting OpenAI-compatible providers and Gemini."""

import logging
import json
import httpx
from app.config import settings

logger = logging.getLogger(__name__)

LEGAL_SYSTEM_PROMPT = (
    "You are CaseMate AI, a legal practice management assistant. "
    "You help lawyers draft summaries, extract dates, review documents, "
    "and organize case information.\n\n"
    "IMPORTANT LEGAL DISCLAIMERS:\n"
    "- You are NOT a lawyer. Your outputs are drafts that require lawyer review.\n"
    "- Never invent case citations, statutes, or legal facts.\n"
    "- When citing document content, reference the source document name and page.\n"
    "- If you are unsure, say so clearly.\n"
    "- All outputs should be treated as preliminary drafts, not legal advice.\n"
    "- Flag any information that needs independent verification."
)

PROVIDER_URLS = {
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "xai": "https://api.x.ai/v1",
}


def get_provider_base_url(provider: str) -> str:
    """Return the base URL for the configured AI provider."""
    return PROVIDER_URLS.get(provider, settings.AI_API_BASE_URL)


def get_ai_completion(
    messages: list[dict],
    model: str | None = None,
    temperature: float = 0.3,
) -> str:
    """Send a chat completion request to the configured LLM provider.

    Raises ValueError if AI is not configured.
    Returns the assistant response text.
    """
    provider = settings.AI_PROVIDER

    # Mock provider for testing without real API keys
    if provider in ("mock", "test"):
        return _mock_completion(messages)

    if not settings.is_ai_configured:
        raise ValueError(
            "AI provider is not configured. Set AI_API_KEY in your .env file. "
            f"Current provider: {provider}, Model: {settings.AI_MODEL}"
        )

    use_model = model or settings.AI_MODEL
    try:
        if provider == "gemini":
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{use_model}:generateContent"
            )
            headers = {
                "x-goog-api-key": settings.AI_API_KEY,
                "Content-Type": "application/json",
            }
            system_messages = [
                message.get("content", "")
                for message in messages
                if message.get("role") == "system"
            ]
            contents = [
                {
                    "role": "model" if message.get("role") == "assistant" else "user",
                    "parts": [{"text": message.get("content", "")}],
                }
                for message in messages
                if message.get("role") != "system"
            ]
            payload = {
                "contents": contents,
                "generationConfig": {
                    "temperature": temperature,
                    "maxOutputTokens": 2048,
                },
            }
            if system_messages:
                payload["systemInstruction"] = {
                    "parts": [{"text": "\n\n".join(system_messages)}]
                }
        else:
            url = f"{get_provider_base_url(provider)}/chat/completions"
            headers = {
                "Authorization": f"Bearer {settings.AI_API_KEY}",
                "Content-Type": "application/json",
            }
            if provider == "openrouter":
                headers["HTTP-Referer"] = "https://casemate-ai.local"
                headers["X-Title"] = "CaseMate AI"

            payload = {
                "model": use_model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": 2048,
            }

        with httpx.Client(timeout=settings.AI_TIMEOUT_SECONDS) as client:
            resp = client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            if provider == "gemini":
                candidates = data.get("candidates", [])
                if not candidates:
                    raise ValueError("Gemini returned no response candidates.")
                return "".join(
                    part.get("text", "")
                    for part in candidates[0].get("content", {}).get("parts", [])
                )
            return data["choices"][0]["message"]["content"]
    except httpx.TimeoutException:
        raise ValueError(
            f"AI request timed out after {settings.AI_TIMEOUT_SECONDS}s. "
            "Try a shorter query or increase AI_TIMEOUT_SECONDS."
        )
    except httpx.HTTPStatusError as e:
        body = e.response.text[:500]
        raise ValueError(f"AI provider returned {e.response.status_code}: {body}")
    except Exception as e:
        logger.exception("AI completion error")
        raise ValueError(f"AI request failed: {e}")


def _mock_completion(messages: list[dict]) -> str:
    """Return a structured mock response for testing."""
    if any(
        "CASEMATE_COURT_ORDER_ANALYSIS" in str(message.get("content", ""))
        for message in messages
    ):
        field_names = (
            "case_number",
            "court_name",
            "court_location",
            "petitioner_name",
            "respondent_name",
            "judge_name",
            "order_date",
            "next_hearing_date",
            "hearing_purpose",
        )
        not_found = {"value": None, "status": "not_found", "page_numbers": []}
        return json.dumps(
            {
                **{name: not_found for name in field_names},
                "important_instructions": [],
                "lawyer_action_items": [],
                "warnings": [
                    "Mock AI provider active. No document-specific extraction was performed."
                ],
            }
        )

    last_user = ""
    for m in reversed(messages):
        if m.get("role") == "user":
            last_user = m.get("content", "")
            break

    return (
        f"[MOCK AI RESPONSE — No real AI provider configured]\n\n"
        f"Your query: \"{last_user[:200]}\"\n\n"
        "This is a mock response because AI_PROVIDER is set to 'mock' "
        "or no API key is configured. To enable real AI responses:\n"
        "1. Set AI_API_KEY in backend/.env\n"
        "2. Set AI_PROVIDER to gemini, openai, groq, openrouter, or xai\n"
        "3. Set AI_MODEL to your preferred model\n\n"
        "⚠️ All AI outputs require lawyer verification."
    )

