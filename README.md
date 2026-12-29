# ULTRON

An advanced AI-powered personal command system.

**[Launch ULTRON ↗](https://ultron-tushar.netlify.app/)** · [Interface](#interface) · [Run locally](#installation-and-startup) · [Hosted architecture](#netlify-deployment) · [Portfolio](https://tusharsthrr.netlify.app/)

![ULTRON command center with the segmented power core and guest composer](docs/screenshots/ultron-command-center.webp)

## Interface

Start typing without signing in. The core tracks connection, dictation, processing and spoken replies. Choose **Save this chat** to keep a temporary conversation in this browser.

![A real guest conversation about planning a meteor shower photo shoot](docs/screenshots/ultron-conversation.webp)

| Startup | Session history |
| --- | --- |
| ![Boot sequence](docs/screenshots/ultron-boot.webp) | ![Browser-local session history](docs/screenshots/ultron-history.webp) |
| **Sign in** | **Registration** |
| ![Sign-in dialog](docs/screenshots/ultron-login.webp) | ![Create account](docs/screenshots/ultron-registration.webp) |

### Mobile and voice

<p align="center">
  <img width="36%" src="docs/screenshots/ultron-mobile.webp" alt="Mobile guest view">
  <img width="36%" src="docs/screenshots/ultron-mobile-chat.webp" alt="Mobile conversation">
</p>

![Voice playback and system settings](docs/screenshots/ultron-voice-settings.webp)

Captured in Edge with the local stack and FreeLLMAPI. The history example uses a disposable test account.

## Project overview

ULTRON is a browser-based command centre. Locally it runs with a React interface, a Java API gateway, and a Python AI engine that connects to an OpenAI-compatible model provider.

## Features

- Account registration, login, and logout through the Java gateway.
- AI chat with browser-local conversation history.
- Browser speech recognition and speech synthesis where supported.
- Language preference selection for supported chat languages.
- Service and model-provider health status.
- Guest-first chat, a collapsible session rail, mobile history drawer, and optional system settings.

## Technology stack

- Frontend: React, TypeScript, Vite, React Router, Framer Motion.
- Java backend: Java 21+ JDK and the JDK HTTP server/API client (no build tool required).
- AI engine: Python, FastAPI, Uvicorn, and Pydantic.
- Model gateway: configurable OpenAI-compatible chat completions API.

## Local architecture

```text
Browser (React / Vite)
        | /api/* (Vite development proxy)
        v
Java API gateway :8080
        | /v1/chat or /v1/guest
        v
FastAPI AI engine :8000
        | /chat/completions
        v
OpenAI-compatible model provider
```

The Java gateway handles local account endpoints and protects account chat with a session cookie. The Python service sends model requests to the configured provider. In development, Vite proxies `/api` requests to the Java gateway.

## Folder structure

```text
.
├── ai-engine/                 # FastAPI AI engine
├── backend-java/              # Java gateway and run instructions
├── src/                       # React application and API client
├── .env.example               # Safe environment-variable template
├── index.html                 # Vite application entry
├── package.json               # Frontend scripts and dependencies
└── vite.config.ts             # Vite configuration and API proxy
```

Local runtime data and generated files (including `.runtime/`, `dist/`, and Python caches) are excluded from Git.

## Prerequisites

- Node.js and npm.
- Java 21 or newer JDK (`java` and `javac`).
- Python 3.9 or newer and `pip` (the Windows Python launcher `py` is used below).
- An account/API key and endpoint for an OpenAI-compatible model provider.

## Installation and startup

Run each service in its own PowerShell terminal from the project root.

### Environment variables

Create a local environment file from the safe template, then edit `.env` and set your provider key:

```powershell
Copy-Item .env.example .env
```

`.env` is intentionally ignored by Git. Set `FREELLM_API_KEY` to your own provider key in that file. Do not put provider credentials in Vite variables or frontend code.

### Python AI engine

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install -r ai-engine\requirements.txt
py -m uvicorn main:app --app-dir ai-engine --host 127.0.0.1 --port 8000
```

The engine loads the root `.env` file. Its health endpoint is `http://127.0.0.1:8000/health`.

### Java backend

In another terminal:

```powershell
New-Item -ItemType Directory -Force .runtime\java | Out-Null
javac -d .runtime\java backend-java\src\main\java\com\ultron\BackendGateway.java
java -cp .runtime\java com.ultron.BackendGateway
```

The gateway listens on `http://127.0.0.1:8080` by default. It stores local account records in `.runtime/auth/users.db`; this runtime data is excluded from Git.

### Frontend

In another terminal:

```powershell
npm ci
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`).

## API and model gateway configuration

The engine reads the root `.env`. Java reads process environment variables only. Set Java overrides in the terminal that starts the gateway.

| Variable | Purpose | Default |
| --- | --- | --- |
| `FREELLM_API_KEY` | Provider credential; required for model requests | — |
| `FREELLM_BASE_URL` | OpenAI-compatible provider API base URL | `http://localhost:3001/v1` |
| `FREELLM_MODEL` | Model name sent to the provider | `auto` |
| `AI_TIMEOUT_SECONDS` | Provider request timeout | `45` |
| `AI_ENGINE_URL` | URL used by the Java gateway for FastAPI | `http://127.0.0.1:8000` |
| `JAVA_PORT` | Java gateway listening port | `8080` |

The frontend uses `/api` by default. The Vite development proxy forwards it to the Java gateway at `http://127.0.0.1:8080`.

## Authentication

Registration and login are implemented in the Java gateway. Passwords are stored as salted PBKDF2 hashes, and the gateway uses an HTTP-only session cookie. The account database is local runtime data, and active sessions are held in memory. No JWT-based authentication is implemented.

## Local guest chat and history

Start the configured provider before testing. Online requires the gateway, engine and a successful provider `GET /models` with a nonempty data list. A successful health check cannot guarantee completion quota. If the provider lacks model listing, the UI stays offline but you can still submit.

- Guests use `POST /api/guest/chat`. The Java gateway forwards only to `/v1/guest`. Account chat stays at `POST /api/chat` and requires an authenticated session.
- Set `$env:GUEST_PER_MINUTE='5'` and `$env:GUEST_PER_DAY='20'` before starting Java to override the defaults. Zero disables guest access. Attempts count even on errors. Rolling windows use the direct peer address, so Vite clients share a loopback budget. Restarting Java resets the counters and sessions.
- Guest requests are limited to 48 KiB, 11 alternating messages, 4,000 characters per message and 12,000 characters of context. Generation requests specify 600 tokens. The engine rejects oversized provider bodies or replies over 4,000 characters. The engine deadline is 27 seconds and the gateway waits up to 30 seconds.
- Guest text lives in page memory and disappears on clear or reload. Messages are sent to the configured model provider, whose own retention rules apply. Browser dictation may also use an external service. Microphone access requires a click. Playback starts disabled.
- **Save this chat** opens account access and adds the active thread once on success. Header sign-in alone leaves an existing temporary thread unsaved. New signed-in chats save automatically after successful replies. The latest 30 conversations are stored under the username in this browser profile and origin. Logout clears the interface and invalidates the cookie. Local data remains readable to anyone with profile or developer-tools access. There is no cross-device sync.

## Netlify deployment

The production build runs `npm run build` on Node 22 and serves `dist` with SPA fallback. The same React app calls a same-origin Netlify Function at `/api/*`. No CORS allowlist or browser provider key is needed.

- **Inference** uses the OpenAI SDK with Netlify AI Gateway credentials injected at runtime. The default model is `gpt-4o-mini`. Health is based on a short inference probe cached for up to five minutes. Generation and probes consume credits.
- **Accounts** use Netlify Database (Postgres), salted scrypt password hashes and secure, HTTP-only sessions expiring after 24 hours. Schema migrations live in `netlify/database/migrations/`. Local development credentials are separate. Transcripts remain browser-local.
- **Usage** defaults to 5 guest requests per minute per IP and 20 per UTC day, with a shared daily ceiling of 100 chat requests across accounts and guests. The hosted service uses fixed windows. Set `GUEST_PER_DAY`, `CHAT_PER_DAY` or `ULTRON_MODEL` in Netlify’s Functions environment to override defaults. No local FreeLLMAPI key or loopback address is required in production.
- **Scope** is a public demo. Email ownership verification, password recovery, and cross-device history are not implemented. Use a unique password. Avoid sensitive prompts. Review usage, account retention and abuse controls before increasing traffic.

## Verification

Run from the repository root after installing the dependencies above.

```powershell
npm run lint
npm run build
python -m unittest discover -s tests -v
```

The integration tests compile Java and start isolated loopback services with a temporary account store and a deterministic provider fixture. They do not use the configured provider key. Verify real generation separately by sending a guest message through Vite.

## Local stack release blockers

Keep these services on loopback. Do not expose FastAPI directly. The browser must reach it through Java. Vite is a development server. Never commit provider credentials, local account data or private keys.

Before public use, isolate and authenticate service traffic, require HTTPS and secure expiring cookies, replace the flat-file account store and regex request parser, add CSRF protection and abuse controls for registration and account chat, and implement shared quotas with trusted client attribution. The local limiter cannot enforce a production spending cap. Move history to authenticated server storage before promising confidential account isolation on shared devices or sync. Review provider retention, speech privacy and timeout handling before release.

## Developer

Built by [Tushar Kumar Suthar](https://github.com/tusharsthrr) · [Developer portfolio](https://tusharsthrr.netlify.app/)
