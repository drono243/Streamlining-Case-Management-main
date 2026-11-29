# CaseMate AI

<p align="center">
  <strong>A clear, secure workspace for the work behind every case.</strong><br>
  <sub>Case management · Client records · Documents · Hearings · Tasks · AI-assisted workflows</sub>
</p>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="CaseMate AI dashboard showing fictional case, client, and hearing summaries" width="100%">
</p>

<p align="center">
  <a href="#demo-checklist">✅ Demo checks</a> ·
  <a href="#product-tour">Product tour</a> ·
  <a href="#getting-started">Get started</a> ·
  <a href="#security-and-privacy">Security</a>
</p>

CaseMate AI brings day-to-day legal practice workflows together in a React and TypeScript interface backed by FastAPI, with optional AI and WhatsApp integrations.

## What it does

- **Cases and clients** — Organize matter details, contacts, hearings, and case activity.
- **Documents** — Manage PDF and DOCX files, extract text, and work with case materials.
- **AI assistant** — Ask questions about case documents with retrieval-augmented generation (RAG).
- **Court order reader** — Extract dates, instructions, and action items from text-based court orders for lawyer review.
- **Tasks and calendar** — Assign work, track completion, and see upcoming hearings.
- **WhatsApp reminders** — Schedule case-specific client reminders through Meta WhatsApp Cloud API, or simulate delivery during development.
- **Access control** — Authenticate users and scope access according to roles and case assignments.

## Demo checklist

The checks below were exercised against an isolated database seeded with fictional records. Green checks mean the local demo flow was observed—not that a live provider or production deployment was certified.

| Area | Verified in the local demo |
|---|---|
| Cases and clients | ✅ Loaded 7 fictional cases and 6 client records from the FastAPI backend |
| Documents | ✅ Loaded 3 seeded PDF/DOCX records |
| Calendar and tasks | ✅ Displayed 4 upcoming hearings; showed open and completed task states |
| AI assistant | ✅ Returned a case-scoped response in **mock mode**; no external AI provider was called |
| WhatsApp reminders | ✅ Created a reminder and exercised **Send Now**; the result was `Simulated (Mock)` and no message was sent to Meta |
| Court order reader | ✅ 9 focused backend tests passed; the screenshot shows the PDF selection and lawyer-review gate, not an AI finding |

## Product tour

All screenshots use fictional demo data. The assistant and WhatsApp screenshots are explicitly in mock/simulation mode; they contain no live client records, API keys, or delivery claims.

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>✅ Case management</strong><br>
      <sub>Searchable matters with status, priority, lawyer, and hearing details.</sub><br><br>
      <img src="docs/screenshots/cases.png" alt="Seven fictional cases with status, priority, and assigned lawyer" width="100%">
    </td>
    <td width="50%" valign="top">
      <strong>✅ Client records</strong><br>
      <sub>Contacts and linked matter counts from the seeded demo database.</sub><br><br>
      <img src="docs/screenshots/clients.png" alt="Six fictional client records and their matter counts" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>✅ Document library</strong><br>
      <sub>PDF and DOCX records linked to their related matters.</sub><br><br>
      <img src="docs/screenshots/documents.png" alt="Document library with fictional PDF and DOCX records" width="100%">
    </td>
    <td width="50%" valign="top">
      <strong>✅ Court order review gate</strong><br>
      <sub>Select a PDF and case; extracted facts require lawyer verification before approval.</sub><br><br>
      <img src="docs/screenshots/court-order-reader.png" alt="Court order reader selecting a fictional PDF and requiring lawyer review" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>✅ Hearing calendar</strong><br>
      <sub>Upcoming court appearances displayed on the monthly calendar.</sub><br><br>
      <img src="docs/screenshots/calendar.png" alt="December 2026 calendar with four fictional hearings" width="100%">
    </td>
    <td width="50%" valign="top">
      <strong>✅ Task tracking</strong><br>
      <sub>Assignments, due dates, priorities, and open work.</sub><br><br>
      <img src="docs/screenshots/tasks.png" alt="Task list with fictional assignments, priorities, and due dates" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>✅ Completion state</strong><br>
      <sub>A completed demo task shown with its check mark and status.</sub><br><br>
      <img src="docs/screenshots/task-completed.png" alt="Completed demo task with a check mark" width="100%">
    </td>
    <td width="50%" valign="top">
      <strong>✅ AI assistant (mock)</strong><br>
      <sub>Shows the case context and a mock response with the lawyer-review warning.</sub><br><br>
      <img src="docs/screenshots/ai-assistant.png" alt="CaseMate AI Assistant returning an explicitly labeled mock response" width="100%">
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <strong>✅ WhatsApp reminders (simulated)</strong><br>
      <sub>Reminder scheduling and mock dispatch; no live WhatsApp message was sent.</sub><br><br>
      <img src="docs/screenshots/reminders.png" alt="Reminder Center showing a simulated mock reminder" width="80%">
    </td>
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
