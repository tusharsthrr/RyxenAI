# ULTRON

An advanced AI-powered personal command system.

## Project overview

ULTRON is a browser-based command centre with a React interface, a Java API gateway, and a Python AI engine that connects to an OpenAI-compatible model provider.

## Features

- Account registration, login, and logout through the Java gateway.
- AI chat with browser-local conversation history.
- Browser speech recognition and speech synthesis where supported.
- Language preference selection for supported chat languages.
- Service and model-provider health status.
- Dashboard and navigation for additional modules; Tasks, Documents, Intelligence, and Settings currently display scaffold pages.

## Technology stack

- Frontend: React, TypeScript, Vite, React Router, Framer Motion.
- Java backend: Java 21+ JDK and the JDK HTTP server/API client (no build tool required).
- AI engine: Python, FastAPI, Uvicorn, and Pydantic.
- Model gateway: configurable OpenAI-compatible chat completions API.

## Architecture

```text
Browser (React / Vite)
        | /api/* (Vite development proxy)
        v
Java API gateway :8080
        | /v1/chat
        v
FastAPI AI engine :8000
        | /chat/completions
        v
OpenAI-compatible model provider
```

The Java gateway handles local account endpoints and protects chat requests with a session cookie. The Python service sends model requests to the configured provider. In development, Vite proxies `/api` requests to the Java gateway.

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

The root `.env` file supports:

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

## Screenshots

Add project screenshots at these paths when available:

![Dashboard screenshot placeholder](docs/screenshots/dashboard.png)
![Chat screenshot placeholder](docs/screenshots/chat.png)

## Security notes

- Never commit `.env`, provider credentials, private keys, certificates, or local runtime account data.
- `.env.example` contains placeholders only; copy it to `.env` and replace the placeholder locally.
- Bind the development services to localhost. The current authentication and gateway setup is intended for local development, not direct public deployment.
- Conversation history is stored in the browser's local storage. Treat browser profile data as sensitive.
