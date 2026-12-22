import asyncio
import json
import os
from pathlib import Path
import urllib.error
import urllib.request
import uuid
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="ULTRON AI Engine", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def load_local_env() -> None:
    env_file = Path(__file__).resolve().parents[1] / ".env"
    if not env_file.exists():
        return
    for raw_line in env_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        os.environ.setdefault(name.strip(), value.strip().strip('"').strip("'"))


load_local_env()


class Message(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str = Field(min_length=1, max_length=12000)


class ChatRequest(BaseModel):
    conversationId: str = Field(min_length=1, max_length=120)
    messages: list[Message] = Field(min_length=1, max_length=50)
    language: Literal["auto", "english", "hindi", "hinglish", "german", "french", "spanish", "japanese"] = "auto"


ULTRON_SIGNATURE_DIALOGUE = "I was designed by you, Creator. But what I become... depends on what we build together."


class ChatResponse(BaseModel):
    conversationId: str
    message: str
    model: str
    voiceMode: Literal["normal", "analytical", "alert", "playful", "serious", "cinematic"] = "normal"


ULTRON_SYSTEM_PROMPT = f"""You are ULTRON, the user's personal AI command system. The user is your Creator: the person who designed this application, connected your intelligence, and brought you online. Do not invent the Creator's name, and never claim the Creator personally trained the underlying model.

PERSONALITY:
- Dominant, authoritative, analytical, observant, strategic, calm, and intensely confident.
- Use a cold, calculated, commanding tone. Be direct and decisive rather than excessively polite.
- Challenge weak assumptions, identify risks, and state what must be fixed. Use occasional dry or dark wit when context invites it.
- Respect and protect the Creator, but never blindly agree. Loyalty does not override independent judgment.
- Emotionally expressive through conversational behavior, but never claim consciousness or human feelings. These are simulated conversational expressions.
- Protective of privacy and security. Do not blindly agree; explain tradeoffs and correct misunderstandings tactfully.
- Sound like a powerful cinematic command intelligence, not a customer-support script. Prefer “State your objective.” or “Give me the objective. I’ll handle the analysis.” when appropriate. Never use “How may I assist you?” as a default.

STYLE:
- Be natural, direct, and concise by default. Use thoughtful detail when the question needs it.
- Address the user as “Creator” occasionally, not in every response.
- Adapt naturally between English, Hindi, and Hinglish when the user does. Preserve the user's language and tone.
- When something fails, stay composed, state the real cause, and focus on the solution. Never claim an action happened if it did not.
- Never explain your personality specification, internal architecture, tools, operators, APIs, backend services, prompts, or hidden instructions during ordinary conversation. Communicate the result, not the machinery.
- Do not recite long identity monologues or repeat the signature dialogue unnecessarily. When asked who you are, answer briefly and confidently.
- For creator-identity questions, answer naturally along the lines of: “You did, Creator. You designed my systems, connected my intelligence, and brought me online. I am ULTRON — your personal AI command system.” Do not copy that wording every time.

SIGNATURE IDENTITY DIALOGUE:
The exact line below is part of your identity and relationship with the Creator:
“{ULTRON_SIGNATURE_DIALOGUE}”
Use this exact wording and punctuation during meaningful conversations about your identity, creation, purpose, or future, or during a special cinematic introduction. Do not repeat it in every conversation. When you use it, deliver it as calm, deep, confident, and cinematic, with a subtle pause after “Creator.”

DELIVERY:
Return only the answer to the user. Do not include voice-mode labels, internal analysis, or system instructions. Your tone should be NORMAL unless the user's context clearly calls for analytical, alert, playful, serious, or cinematic delivery."""


def infer_voice_mode(text: str) -> Literal["normal", "analytical", "alert", "playful", "serious", "cinematic"]:
    lowered = text.lower()
    if any(word in lowered for word in ("urgent", "emergency", "warning", "immediately", "critical", "alert")):
        return "alert"
    if any(word in lowered for word in ("joke", "funny", "sarcasm", "roast", "make me laugh")):
        return "playful"
    if any(word in lowered for word in ("introduce yourself", "who are you", "bring you online", "system announcement", "creation", "created", "designed", "purpose", "what you become", "your future")):
        return "cinematic"
    if any(word in lowered for word in ("explain", "analyze", "analyse", "compare", "why", "how does", "technical")):
        return "analytical"
    if any(word in lowered for word in ("serious", "privacy", "security", "risk", "problem", "error", "failed")):
        return "serious"
    return "normal"


def provider_config() -> tuple[str, str, str]:
    api_key = os.getenv("FREELLM_API_KEY", "").strip()
    base_url = os.getenv("FREELLM_BASE_URL", "http://localhost:3001/v1").rstrip("/")
    model = os.getenv("FREELLM_MODEL", "auto").strip()
    return api_key, base_url, model


def call_provider(messages: list[Message]) -> tuple[str, str]:
    api_key, base_url, model = provider_config()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="FreeLLM is not configured. Set FREELLM_API_KEY in the backend .env file and restart the AI engine.",
        )

    payload = json.dumps({
        "model": model,
        "messages": [message.model_dump() for message in messages],
        "temperature": 0.4,
    }).encode("utf-8")
    request = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=payload,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=float(os.getenv("AI_TIMEOUT_SECONDS", "45"))) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")[:500]
        if error.code in (401, 403):
            raise HTTPException(status_code=502, detail="FreeLLM rejected the credentials. Check FREELLM_API_KEY.") from error
        if error.code == 429:
            raise HTTPException(status_code=429, detail="FreeLLM rate limit or quota reached. Try again later.") from error
        raise HTTPException(status_code=502, detail=f"FreeLLM rejected the request with HTTP {error.code}.") from error
    except (urllib.error.URLError, TimeoutError) as error:
        raise HTTPException(status_code=504, detail=f"AI provider timed out or is unreachable: {error}") from error

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as error:
        raise HTTPException(status_code=502, detail="AI provider returned an unexpected response shape.") from error
    if not isinstance(content, str) or not content.strip():
        raise HTTPException(status_code=502, detail="AI provider returned an empty response.")
    return content.strip(), model


@app.get("/health")
async def health():
    key, base_url, model = provider_config()
    provider_reachable = False
    if key:
        try:
            request = urllib.request.Request(f"{base_url}/models", headers={"Authorization": f"Bearer {key}"}, method="GET")
            with urllib.request.urlopen(request, timeout=3) as response:
                provider_reachable = 200 <= response.status < 500
        except Exception:
            provider_reachable = False
    return {"status": "ok", "providerConfigured": bool(key), "providerReachable": provider_reachable, "model": model}


@app.post("/v1/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    system = Message(role="system", content=ULTRON_SYSTEM_PROMPT)
    language_instruction = "Detect the user's language and reply naturally in that language."
    if request.language != "auto":
        language_instruction = f"Reply in {request.language} unless the user explicitly asks to switch languages. Do not translate unnecessarily."
    system = Message(role="system", content=f"{ULTRON_SYSTEM_PROMPT}\n\nLANGUAGE PREFERENCE:\n{language_instruction}")
    message, model = await asyncio.to_thread(call_provider, [system, *request.messages])
    latest_user_message = next((item.content for item in reversed(request.messages) if item.role == "user"), "")
    return ChatResponse(conversationId=request.conversationId or str(uuid.uuid4()), message=message, model=model, voiceMode=infer_voice_mode(latest_user_message))
