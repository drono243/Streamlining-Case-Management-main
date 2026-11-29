# CaseMate AI — Streamlining Case Management

An AI-powered legal practice management system designed for law firms, solo practitioners, and legal teams to streamline case workflows, document analysis, client communications, hearing reminders, and task tracking.

---

## 🌟 Key Features

- **Case & Client Management**: Full lifecycle tracking of legal matters, court filings, hearing schedules, and client contact profiles.
- **Role-Based Access Control (RBAC)**: Secure authentication with granular permissions for `Admin`, `Lawyer`, and `Staff` roles.
- **AI Legal Assistant & RAG**: Provider-independent LLM assistant with Retrieval-Augmented Generation (RAG) over uploaded case filings, discovery documents, and contracts.
- **Document Management**: Secure upload, preview, indexing, and text extraction for legal briefs, contracts, and court orders (PDF & DOCX).
- **AI Court Order Reader**: Extracts structured case details, hearing dates, instructions, and lawyer action items from text-based court-order PDFs, with page references and lawyer approval before saving. Scanned PDFs require OCR, which is not currently included.
- **Automated Hearing & Task Reminders**: Multi-channel scheduling engine with background workers and concurrency-safe dispatch.
- **Official WhatsApp Business Cloud API Integration**:
  - Meta Graph API v21.0 integration.
  - HMAC-SHA256 webhook signature validation and idempotent message deduplication.
  - 24-hour customer care window compliance and template fallback (`hearing`, `deadline`, `status`).
  - Opt-in and opt-out (`STOP`, `UNSUBSCRIBE`, `START`) consent tracking.
  - Development simulation mode clearly separated from live delivery.

---

## 🏗️ Architecture

```
code/
├── backend/                  # FastAPI Python Backend
│   ├── app/
│   │   ├── models/          # SQLAlchemy ORM models (Cases, Clients, Tasks, Documents, WhatsApp, Users)
│   │   ├── routers/         # API endpoints (Auth, Cases, Clients, Tasks, Documents, AI, WhatsApp)
│   │   ├── schemas/         # Pydantic v2 validation models
│   │   ├── services/        # AI Provider, RAG Service, Document Processor, WhatsApp Client
│   │   ├── auth.py          # JWT authentication, bcrypt password hashing, RBAC guards
│   │   ├── config.py        # Centralized settings and environment validation
│   │   ├── database.py      # SQLite / SQLAlchemy engine configuration
│   │   ├── main.py          # FastAPI application entrypoint
│   │   └── seed.py          # Idempotent demo database seeder
│   ├── reset_password.py    # Admin password reset utility CLI
│   ├── test_api.py          # Comprehensive PyTest test suite (11/11 passing)
│   └── requirements.txt     # Python dependencies
│
├── casemate-ai/             # React + Vite + TypeScript Frontend
│   ├── src/
│   │   ├── components/      # UI components, ProtectedRoute, AppShell
│   │   ├── context/         # AuthContext with token refresh and persistent sessions
│   │   ├── pages/           # Dashboard, Cases, Clients, Tasks, Documents, Calendar, AI Assistant, WhatsApp, Reminders
│   │   └── services/        # Axios API client
│   └── package.json
│
└── figma-bridge/            # Figma API integration tools & assets
```

---

## 🚀 Getting Started

### Prerequisites

- **Python 3.11+**
- **Node.js 18+** & **npm** / **pnpm**

---

### Backend Setup

1. **Navigate to the backend directory**:
   ```bash
   cd backend
   ```

2. **Create and activate a virtual environment**:
   ```bash
   python -m venv .venv
   # Windows:
   .\.venv\Scripts\activate
   # macOS / Linux:
   source .venv/bin/activate
   ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` before the first start. Set `JWT_SECRET_KEY` to a cryptographically random value of at least 32 characters and set a unique `ADMIN_BOOTSTRAP_PASSWORD`. The application refuses to bootstrap an administrator without an explicit password. In development only, an unset JWT key is generated temporarily and invalidates sessions on restart.

   For local testing without external services, set `AI_PROVIDER="mock"`, leave `AI_API_KEY` empty, and set `WHATSAPP_ENABLED=true` while leaving Meta credentials empty. WhatsApp sends are then simulated. Configure real provider credentials through a secure secrets manager, not a shared archive.

5. **Run the API server**:
   ```bash
   uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
   ```
   Interactive API documentation will be available at [http://127.0.0.1:8001/docs](http://127.0.0.1:8001/docs).

6. **Install test dependencies and run the automated test suite**:
   ```bash
   pip install -r requirements-dev.txt
   pytest -v test_api.py
   ```

   The isolated AI Court Order Reader tests use the mock provider and a temporary database:
   ```bash
   pytest -v tests/test_court_order_reader.py
   ```

---

### Frontend Setup

1. **Navigate to the frontend directory**:
   ```bash
   cd casemate-ai
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Start the development server**:
   ```bash
   npm run dev -- --port 8443
   ```
   The application UI will be accessible at [http://localhost:8443](http://localhost:8443).

4. **Build for production**:
   ```bash
   npm run build
   ```

---

## 🔒 Security & Privacy

- **No Hardcoded Secrets**: Secrets and access tokens reside strictly in `backend/.env` and are never committed to version control or returned in frontend responses.
- **Attorney-Client Privilege Guards**: Case and client communications are strictly scoped to assigned lawyers and staff members.
- **Atomic Concurrency**: Background reminder schedulers use atomic compare-and-swap claims to prevent duplicate messaging.
- **Fail-Closed Webhook Verification**: Meta WhatsApp webhooks require valid HMAC-SHA256 signatures before event ingestion.

---

## 📄 License

This project is licensed under the MIT License.
