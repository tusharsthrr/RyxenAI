<div align="center">
  <img src="assets/ryxen.svg" width="74" alt="RyxenAI logo">
  <h1>RyxenAI</h1>
  <p><strong>Intelligence. Unleashed.</strong></p>
  <p><a href="https://ryxenai.netlify.app/">Launch RyxenAI ↗</a> · <a href="#gallery">Gallery</a> · <a href="#local-setup">Local setup</a> · <a href="https://tusharsthrr.netlify.app/">Developer portfolio</a></p>
</div>

![RyxenAI welcome screen in dark mode](docs/screenshots/ryxenai-welcome.webp)

RyxenAI is a personal AI workspace for answering questions, comparing sources and drafting text. Start a temporary chat without an account, or sign in to organize conversations and keep reusable notes in your browser.

## Inside the workspace

| Workflow | What you can do |
| --- | --- |
| Chat | Stream a reply, stop receiving it, retry, regenerate or edit a prompt into a separate branch. Copy code and export responses as Markdown. |
| Read | Render Markdown tables, equations and highlighted code. Use the browser's speech engine to read replies aloud. |
| Compose | Dictate a prompt, choose a language or insert a small text, code or CSV file into your draft for review before sending. |
| Organize | Search, pin, rename and delete saved chats. Choose individual notes from Memory to add to a prompt. |
| Source research | Paste sources separated by `---` on its own line. Generate a plan, optionally review evidence and export a report. Check generated references against the original passages. |
| Writing agent | Set an objective and instructions. Budget two or three model requests for planning, drafting and review. Pause between steps, cancel or resume from a saved checkpoint. |

![A real conversation about photographing a meteor shower](docs/screenshots/ryxenai-conversation.webp)

## Gallery

Captured from the running local application with a disposable account and sample inputs. Select an image for a closer look.

| Source research | Writing agent |
| --- | --- |
| ![Source comparison](docs/screenshots/ryxenai-research.webp) | ![Writing task](docs/screenshots/ryxenai-agent.webp) |
| **Memory** | **Voice and settings** |
| ![Reusable notes](docs/screenshots/ryxenai-memory.webp) | ![Voice preferences](docs/screenshots/ryxenai-voice-settings.webp) |
| **Light appearance** | **Conversation history** |
| ![Light theme](docs/screenshots/ryxenai-light.webp) | ![Saved chats](docs/screenshots/ryxenai-history.webp) |
| **Sign in** | **Registration** |
| ![Login](docs/screenshots/ryxenai-login.webp) | ![Registration](docs/screenshots/ryxenai-register.webp) |

<p align="center">
  <img width="31%" src="docs/screenshots/ryxenai-mobile.webp" alt="Phone welcome screen">
  &nbsp;
  <img width="31%" src="docs/screenshots/ryxenai-mobile-chat.webp" alt="Phone conversation">
</p>

<details>
<summary>Startup screen</summary>

![RyxenAI opening the workspace](docs/screenshots/ryxenai-boot.webp)

</details>

## Architecture

The same React and TypeScript client runs in both environments. Vite builds the static application. The client calls relative `/api` endpoints and reads newline-delimited JSON for streamed replies.

```text
Browser  ·  React, TypeScript, CSS, Web Speech
   │
   ├─ Local   → Vite proxy → Java gateway → FastAPI → OpenAI-compatible provider
   │
   └─ Hosted  → Netlify Functions → OpenAI
                        └─ Netlify Database · accounts, sessions and request limits
```

The interface uses the native Apple system font where available and self-hosted [Inter](assets/Inter-LICENSE.txt) elsewhere. React Markdown, remark-gfm, KaTeX and React Syntax Highlighter handle rich responses.

## Local setup

Install Node.js 22.12+ with npm, a JDK 21+ and Python 3.11+. You also need a running OpenAI-compatible service with model listing and chat completions. Run these commands in PowerShell.

```powershell
git clone https://github.com/tusharsthrr/RyxenAI.git
cd RyxenAI
npm ci
python -m venv .venv
.venv\Scripts\python -m pip install -r ai-engine/requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set the local provider details in `.env`. Start each service in its own terminal from the repository root.

**1. Python engine**

```powershell
.venv\Scripts\python -m uvicorn main:app --app-dir ai-engine --host 127.0.0.1 --port 8000
```

**2. Java gateway**

```powershell
New-Item -ItemType Directory -Force .runtime/java | Out-Null
javac -d .runtime/java backend-java/src/main/java/com/ultron/BackendGateway.java
java -cp .runtime/java com.ultron.BackendGateway
```

**3. Web client**

```powershell
npm run dev -- --host 127.0.0.1
```

Open [the local workspace](http://127.0.0.1:5173/) and check [API health](http://127.0.0.1:5173/api/health). On macOS or Linux use `.venv/bin/python`, `cp -n .env.example .env` and `mkdir -p .runtime/java`.

### Configuration

| Scope | Variables | Purpose |
| --- | --- | --- |
| Python · root `.env` | `FREELLM_API_KEY`, `FREELLM_BASE_URL`, `FREELLM_MODEL` | Backend credential, provider base URL including `/v1` and model identifier. |
| Python | `AI_TIMEOUT_SECONDS` | Account request timeout in seconds, default 45. |
| Java · process environment | `JAVA_PORT`, `AI_ENGINE_URL` | Defaults to port 8080 and `http://127.0.0.1:8000`. Adjust the Vite proxy if changing the gateway port. |
| Java · process environment | `GUEST_PER_MINUTE`, `GUEST_PER_DAY` | Guest request limits. Java does not read the root `.env`. |
| Browser | `VITE_API_BASE_URL` | Optional public API prefix. Defaults to `/api`. Never put credentials in Vite variables. |
| Netlify Functions | `OPENAI_API_KEY`, `ULTRON_MODEL` | Server-only API key and optional model override. The default is `gpt-4o-mini`. The existing variable name is retained for compatibility. |
| Netlify Functions | `GUEST_PER_DAY`, `CHAT_PER_DAY` | Daily guest and site allowances, defaulting to 20 and 100. |

Netlify builds with `npm run build`, publishes `dist` and serves `netlify/functions/api.mts` under `/api/*`. Hosted accounts require Netlify Database with the migrations in this repository. The hosted deployment runs independently of the local Java and Python services.

## Privacy and limits

- Messages, inserted file text and selected notes are sent to the configured model provider when submitted. Avoid sensitive information. Speech recognition may use a browser vendor's online service.
- Hosted passwords use salted scrypt hashes. Local passwords use PBKDF2. Session cookies are HTTP-only. Local and hosted accounts are separate.
- Signed-in history retains up to 30 chats in browser storage. Notes and one checkpoint per workspace also stay on that browser profile and origin. Signing out does not erase local data. A hostname change requires a fresh sign-in and cannot transfer browser storage.
- Guest chats are temporary. Model requests consume provider quota even if the browser stops receiving a response. Closing a workspace stops its foreground workflow.
- The layout adapts to phones, tablets and desktops. Browser speech support and installed voices vary. Dictation needs microphone permission and HTTPS or localhost. Automated checks use Edge with desktop and emulated mobile viewports.

## Project map

| Path | Contents |
| --- | --- |
| [src](src/) | Interface, typography, speech, response rendering and workflows |
| [assets](assets/) | Logo, manifest and font license |
| [ai-engine](ai-engine/) | Python provider adapter |
| [backend-java](backend-java/) | Local gateway and authentication |
| [netlify](netlify/) | Hosted API and database migrations |
| [tests](tests/) | Isolated gateway and browser regression tests |

### Checks

Run `npm run build` for type checking and bundling. With the Python environment active, run `python -m unittest discover -s tests` for isolated API checks. With Vite running and Edge installed, run `npm run test:typography` for responsive UI checks using local fixtures.

### Planned work

Live web retrieval, automatic citation verification, provider selection, cross-device chat sync, PDF and image analysis, full-duplex voice and persistent background workers remain future work.

---

Built by [Tushar Kumar Suthar](https://github.com/tusharsthrr) · [Portfolio](https://tusharsthrr.netlify.app/)
