import asyncio
import json
import os
import time
from fastapi.responses import StreamingResponse
from pathlib import Path
import urllib.error
import urllib.request
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="RyxenAI Engine", version="1.0.0")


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


class ConversationMessage(Message):
    role: Literal["user", "assistant"]


class ChatRequest(BaseModel):
    conversationId: str = Field(min_length=1, max_length=120)
    messages: list[ConversationMessage] = Field(min_length=1, max_length=50)
    stream: bool = False
    language: Literal["auto", "english", "hindi", "hinglish", "german", "french", "spanish", "japanese"] = "auto"


class GuestMessage(ConversationMessage, extra="forbid"):
    content: str = Field(min_length=1, max_length=4000)


class GuestRequest(ChatRequest, extra="forbid"):
    messages: list[GuestMessage] = Field(min_length=1, max_length=11)


class ChatResponse(BaseModel):
    conversationId: str
    message: str
    model: str
    voiceMode: Literal["normal", "analytical", "alert", "playful", "serious", "cinematic"] = "normal"


profile = json.loads(Path(__file__).with_name("identity.json").read_text(encoding="utf-8"))
RYXEN_SYSTEM_PROMPT = "\n".join([*profile["identity"], "", "Public creator profile:", *profile["creator"]])


# Inspect the opening across token boundaries before streaming any provider text.
BLOCKED = [*profile["internalMarkers"], *(line[:48].lower() for line in profile["identity"])]


def check_reply(text: str) -> None:
    opening = text[:96].lower()
    if any(marker in opening for marker in BLOCKED):
        raise ValueError("Internal model output")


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


def events(response, guest, voice):
    deadline = time.monotonic() + (26 if guest else 46)
    length = 0
    pending = []
    started = False
    try:
        with response:
            for _ in range(16000):
                line = response.readline(65537)
                if not line or len(line) > 65536 or time.monotonic() > deadline:
                    break
                if not line.startswith(b"data:"):
                    continue
                raw = line[5:].strip()
                if raw == b"[DONE]":
                    if length:
                        if pending:
                            check_reply("".join(pending))
                            for token in pending:
                                yield json.dumps({"delta": token}) + "\n"
                        yield json.dumps({"done": True, "voiceMode": voice}) + "\n"
                        return
                    break
                choices = json.loads(raw).get("choices")
                if not choices:
                    continue
                text = choices[0].get("delta", {}).get("content")
                if text:
                    length += len(text)
                    if length > (4000 if guest else 12000):
                        break
                    if not started:
                        pending.append(text)
                        if length < 96:
                            continue
                        text = "".join(pending)
                        check_reply(text)
                        pending.clear()
                        started = True
                    yield json.dumps({"delta": text}) + "\n"
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    yield json.dumps({"detail": "Incomplete or oversized response. Please retry."}) + "\n"


def call_provider(messages: list[Message], guest: bool = False, stream: bool = False):
    api_key, base_url, model = provider_config()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="FreeLLM is not configured. Set FREELLM_API_KEY in the backend .env file and restart the AI engine.",
        )

    payload = json.dumps({
        "model": model,
        **({"stream": True} if stream else {}),
        "messages": [message.model_dump() for message in messages],
        "temperature": 0.4,
        **({"max_tokens": 600} if guest else {}),
    }).encode("utf-8")
    request = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=payload,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        response = urllib.request.urlopen(request, timeout=24 if guest else float(os.getenv("AI_TIMEOUT_SECONDS", "45")))
        if stream and response.headers.get_content_type() == "text/event-stream":
            return StreamingResponse(events(response, guest, infer_voice_mode(messages[-1].content)), media_type="application/x-ndjson")
        with response:
            data = json.loads(response.read(262144 if guest else -1).decode("utf-8"))
    except urllib.error.HTTPError as error:
        if error.code in (401, 403):
            raise HTTPException(status_code=502, detail="FreeLLM rejected the credentials. Check FREELLM_API_KEY.") from error
        if error.code == 429:
            raise HTTPException(status_code=429, detail="FreeLLM rate limit or quota reached. Try again later.") from error
        raise HTTPException(status_code=502, detail=f"FreeLLM rejected the request with HTTP {error.code}.") from error
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        raise HTTPException(status_code=504, detail="Provider unavailable or invalid response. Retry later.") from error

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as error:
        raise HTTPException(status_code=502, detail="AI provider returned an unexpected response shape.") from error
    if not isinstance(content, str) or not content.strip():
        raise HTTPException(status_code=502, detail="AI provider returned an empty response.")
    if guest and len(content.strip()) > 4000:
        raise HTTPException(502, "Reply exceeded the guest limit. Request a shorter answer.")
    try:
        check_reply(content)
    except ValueError as error:
        raise HTTPException(502, "No usable reply. Please retry.") from error
    return content.strip(), model


@app.get("/health")
def health():
    key, base_url, model = provider_config()
    provider_reachable = False
    if key:
        try:
            request = urllib.request.Request(f"{base_url}/models", headers={"Authorization": f"Bearer {key}"}, method="GET")
            with urllib.request.urlopen(request, timeout=3) as response:
                models = json.loads(response.read(1048576)).get("data")
                provider_reachable = 200 <= response.status < 300 and isinstance(models, list) and bool(models)
        except Exception:
            provider_reachable = False
    return {"status": "ok", "providerConfigured": bool(key), "providerReachable": provider_reachable, "model": model}


@app.post("/v1/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    return await complete(request, False)


@app.post("/v1/guest", response_model=ChatResponse)
async def guest_chat(request: GuestRequest):
    if (request.messages[-1].role != "user"
            or any(not item.content.strip() for item in request.messages)
            or sum(len(item.content) for item in request.messages) > 12000
            or any(item.role != ("user" if i % 2 == 0 else "assistant")
                   for i, item in enumerate(reversed(request.messages)))):
        raise HTTPException(400, "Invalid guest conversation or context too long.")
    try:
        return await asyncio.wait_for(complete(request, True), timeout=27)
    except asyncio.TimeoutError as error:
        raise HTTPException(504, "Guest request timed out. Try again.") from error


async def complete(request: ChatRequest, guest: bool):
    language_instruction = "Detect the user's language and reply naturally in that language."
    if request.language != "auto":
        language_instruction = f"Reply in {request.language} unless the user explicitly asks to switch languages. Do not translate unnecessarily."
    system = Message(role="system", content=f"{RYXEN_SYSTEM_PROMPT}\n\nLANGUAGE PREFERENCE:\n{language_instruction}")
    result = await asyncio.to_thread(call_provider, [system, *request.messages], guest, request.stream)
    if isinstance(result, StreamingResponse):
        return result
    message, model = result
    latest_user_message = next((item.content for item in reversed(request.messages) if item.role == "user"), "")
    return ChatResponse(conversationId=request.conversationId, message=message, model=model, voiceMode=infer_voice_mode(latest_user_message))
