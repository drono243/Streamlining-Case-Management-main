# CaseMate AI

**A secure, AI-assisted workspace for managing legal cases, clients, documents, and deadlines.**

CaseMate AI brings day-to-day legal practice workflows together in one place, with a React interface, a FastAPI backend, and optional AI and WhatsApp integrations.

## At a glance

- **Cases and clients** — Keep matter details, contacts, hearings, and activity organized.
- **Documents** — Upload and review PDF and DOCX files, extract text, and work with case materials.
- **AI assistant** — Ask questions about case documents with retrieval-augmented generation (RAG).
- **Court order reader** — Extract dates, instructions, and action items from text-based court-order PDFs for lawyer review.
- **Tasks and reminders** — Track work and schedule case-specific WhatsApp reminders.
- **Access control** — Authenticate users and scope access according to roles and case assignments.
- **WhatsApp integration** — Connect Meta WhatsApp Cloud API for live delivery, or use simulation mode during development.

## Screenshots

These previews use fictional demo records. Integrations are disabled or in mock mode; no live client data or credentials are shown.

<table>
  <tr>
    <td align="center"><strong>Dashboard</strong><br><img src="docs/screenshots/dashboard.png" alt="CaseMate AI dashboard with fictional case and task summaries" width="100%"></td>
    <td align="center"><strong>Case management</strong><br><img src="docs/screenshots/cases.png" alt="Cases list showing a fictional legal matter" width="100%"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><strong>WhatsApp Reminder Center</strong><br><img src="docs/screenshots/reminders.png" alt="WhatsApp Reminder Center in demo mode" width="80%"></td>
  </tr>
</table>

## Project structure

```text
.
├── backend/                 # FastAPI API, database models, and services
│   ├── app/
│   │   ├── models/          # SQLAlchemy models
│   │   ├── routers/         # API routes
│   │   ├── schemas/         # Request and response validation
│   │   └── services/        # AI, document, and WhatsApp services
│   ├── tests/               # Focused automated tests
│   └── requirements.txt
├── casemate-ai/             # React, TypeScript, and Vite frontend
├── docs/
│   └── screenshots/         # README preview images
└── figma-bridge/            # Figma integration tools and assets
```

## Getting started

### Requirements

- Python **3.11 or newer**
- Node.js **20.19+** or **22.12+**, and npm

### 1. Configure and run the backend

From the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` before the first start:

- Set `JWT_SECRET_KEY` to a unique, random value of at least 32 characters.
- Set a unique `ADMIN_BOOTSTRAP_PASSWORD`. It is only used when creating the first administrator.
- For offline testing, set `AI_PROVIDER="mock"` and leave the AI key empty.
- To simulate WhatsApp sends, set `WHATSAPP_ENABLED=true` and leave the Meta credentials empty.

Start the API:

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

The API health check is at [http://127.0.0.1:8001/api/health](http://127.0.0.1:8001/api/health), and interactive API docs are at [http://127.0.0.1:8001/docs](http://127.0.0.1:8001/docs).

### 2. Run the frontend

In a second terminal, from the project root:

```powershell
cd casemate-ai
npm install
npm run dev -- --port 8443
```

Open [http://127.0.0.1:8443](http://127.0.0.1:8443). The frontend uses the local API at port `8001` by default.

### 3. Run tests and build

Backend tests:

```powershell
cd backend
pip install -r requirements-dev.txt
pytest -v test_api.py
pytest -v tests/test_court_order_reader.py
```

Frontend production build:

```powershell
cd casemate-ai
npm run build
```

## Integrations

### AI providers

Set `AI_PROVIDER` and the corresponding `AI_API_KEY` in `backend/.env` to enable a supported provider. Use `AI_PROVIDER="mock"` for local development without an external AI service.

### WhatsApp Cloud API

Live delivery requires valid Meta credentials in `backend/.env`, including the phone number ID, access token, and app secret. Keep these values private and out of screenshots, source control, and shared ZIP files. With WhatsApp enabled but credentials unconfigured, reminders run in simulation mode rather than sending messages.

## Security and privacy

- Never commit `.env` files, API keys, access tokens, or real client records.
- Use a unique production `JWT_SECRET_KEY` and a strong administrator password.
- Configure real integrations through a secure secrets manager when deploying.
- Case and conversation access is scoped according to the authenticated user and applicable case permissions.
- Webhook events are validated using HMAC-SHA256 signatures before processing.

## License

This project is licensed under the MIT License.
