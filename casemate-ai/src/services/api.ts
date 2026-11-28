// Centralized HTTP boundary for the FastAPI service.
// Uses VITE_API_BASE_URL (defaults to http://127.0.0.1:8001) and ensures /api prefix.
const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const rawBase = envUrl || "http://127.0.0.1:8001";
export const API_BASE_URL = rawBase.endsWith("/api")
  ? rawBase
  : `${rawBase.replace(/\/+$/, "")}/api`;

export interface UserRecord {
  id: number;
  email: string;
  full_name: string;
  role: "Admin" | "Lawyer" | "Staff" | string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: UserRecord;
}

export const TOKEN_STORAGE_KEY = "casemate_auth_token";
export const USER_STORAGE_KEY = "casemate_auth_user";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredAuth(token: string, user: UserRecord): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

export function getStoredUser(): UserRecord | null {
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export interface WhatsAppConfigRecord {
  enabled: boolean;
  configured: boolean;
  api_version: string;
  phone_number_id?: string | null;
  business_account_id?: string | null;
  webhook_url: string;
  message?: string;
}

export interface WhatsAppContactRecord {
  id: number;
  phone_number: string;
  display_name?: string | null;
  client_id?: string | null;
  client_name?: string | null;
  opt_in_status: boolean;
  opt_in_timestamp: string;
  opt_out_timestamp?: string | null;
  is_within_24h_window: boolean;
  last_incoming_at?: string | null;
  unread_count: number;
  last_message?: string | null;
  last_message_time?: string | null;
}

export interface WhatsAppMessageRecord {
  id: number;
  wamid?: string | null;
  contact_id: number;
  case_id?: number | null;
  direction: "inbound" | "outbound" | string;
  message_type: string;
  content: string;
  template_name?: string | null;
  status: "pending" | "sent" | "delivered" | "read" | "failed" | string;
  error_message?: string | null;
  timestamp: string;
  delivered_at?: string | null;
  read_at?: string | null;
}

export interface ScheduledReminderRecord {
  id: number;
  case_id: number;
  case_number?: string | null;
  case_title?: string | null;
  client_id: string;
  client_name?: string | null;
  client_phone?: string | null;
  task_id?: number | null;
  reminder_type: string;
  scheduled_for: string;
  channel: string;
  status: "Scheduled" | "Sent" | "Failed" | "Cancelled" | string;
  message_text: string;
  template_key?: string | null;
  retry_count: number;
  last_error?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface ClientRecord {
  id: string;
  name: string;
  contact?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  status: "Active" | "Inactive" | string;
  created_at?: string;
  matters_count?: number;
}

export interface ClientDetailRecord extends ClientRecord {
  cases?: Array<{
    id: number;
    case_number: string;
    title: string;
    status: string;
    priority: string;
    case_type: string;
    next_hearing_date?: string | null;
  }>;
}

export interface CaseRecord {
  id: number;
  case_number: string;
  title: string;
  client_id: string;
  client_name?: string | null;
  case_type: string;
  court_name?: string | null;
  status: "Active" | "Pending" | "Closed" | string;
  priority: "High" | "Medium" | "Low" | string;
  assigned_lawyer: string;
  filing_date?: string | null;
  next_hearing_date?: string | null;
  description?: string | null;
  created_at?: string;
  updated_at?: string;

  // Compatibility fields returned by backend
  client?: string | null;
  court?: string | null;
  type?: string;
  attorney?: string;
  nextHearing?: string | null;
  filingDate?: string | null;
}

export interface TaskRecord {
  id: number;
  title: string;
  description?: string | null;
  status: "Pending" | "In Progress" | "Completed" | string;
  priority: "High" | "Medium" | "Low" | string;
  due_date?: string | null;
  assigned_to?: string | null;
  case_id?: number | null;
  client_id?: string | null;
  created_at?: string;
  updated_at?: string;

  // Metadata & computed fields
  case_number?: string | null;
  case_title?: string | null;
  client_name?: string | null;
  case?: string;
  caseId?: string;
  assignee?: string;
  dueDate?: string;
  due?: string;
  done?: boolean;
  overdue?: boolean;
}

export interface SourceRef {
  document_name: string;
  page?: number | null;
  chunk_preview?: string;
}

export interface ChatMessageRecord {
  id: number;
  role: "user" | "assistant" | "system" | string;
  content: string;
  sources?: SourceRef[];
  created_at: string;
}

export interface ConversationRecord {
  id: number;
  title: string;
  case_id?: number | null;
  case_number?: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetailRecord {
  id: number;
  title: string;
  case_id?: number | null;
  case_number?: string | null;
  messages: ChatMessageRecord[];
  created_at: string;
  updated_at: string;
}

export interface ChatResponseRecord {
  message: string;
  conversation_id: number;
  sources: SourceRef[];
  ai_configured: boolean;
}

export interface AIConfigStatus {
  configured: boolean;
  provider: string;
  model: string;
  message?: string;
}

export interface CourtOrderFindingRecord {
  value: string | null;
  status: "found" | "uncertain" | "not_found";
  page_numbers: number[];
  verified: boolean;
}

export interface CourtOrderAnalysisRecord {
  case_number: CourtOrderFindingRecord;
  court_name: CourtOrderFindingRecord;
  court_location: CourtOrderFindingRecord;
  petitioner_name: CourtOrderFindingRecord;
  respondent_name: CourtOrderFindingRecord;
  judge_name: CourtOrderFindingRecord;
  order_date: CourtOrderFindingRecord;
  next_hearing_date: CourtOrderFindingRecord;
  hearing_purpose: CourtOrderFindingRecord;
  important_instructions: CourtOrderFindingRecord[];
  lawyer_action_items: CourtOrderFindingRecord[];
  warnings: string[];
}

export interface CourtOrderAnalyzeResponseRecord {
  document_id: number;
  case_id: number;
  document_name: string;
  page_count: number;
  analysis: CourtOrderAnalysisRecord;
  is_mock: boolean;
  disclaimer: string;
}

export interface CourtOrderApprovalResponseRecord {
  analysis_id: number;
  document_id: number;
  case_id: number;
  next_hearing_date_updated: boolean;
  message: string;
  disclaimer: string;
}

export interface DocumentProcessingRecord {
  document_id: number;
  processed: boolean;
  chunk_count: number;
  total_chars: number;
  message: string;
}

export interface SummarizeResponseRecord {
  summary: string;
  document_name: string;
  sources: SourceRef[];
}

export interface ExtractedDateRecord {
  date: string;
  description: string;
  context?: string;
}

export interface DateExtractionResponseRecord {
  dates: ExtractedDateRecord[];
  document_name: string;
  sources: SourceRef[];
}

export interface DocumentRecord {
  id: number;
  original_filename: string;
  content_type: string;
  file_size: number;
  document_type: string;
  description?: string | null;
  uploaded_at: string;
  case_id?: number | null;
  client_id?: string | null;
  case_number?: string | null;
  case_title?: string | null;
  client_name?: string | null;
  download_url: string;

  // Frontend compatibility computed properties
  name?: string;
  case?: string;
  caseId?: string;
  type?: string;
  category?: string;
  size?: string;
  modified?: string;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const defaultHeaders: Record<string, string> = {};
  if (!(options.body instanceof FormData)) {
    defaultHeaders["Content-Type"] = "application/json";
  }

  // Attach JWT Bearer token if present
  const token = getStoredToken();
  if (token) {
    defaultHeaders["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      // Auto-clear invalid/expired session and trigger redirect if not already on login
      clearStoredAuth();
      if (typeof window !== "undefined" && !window.location.pathname.includes("/login")) {
        window.location.href = "/login?expired=true";
      }
    }

    const errorBody = await response.json().catch(() => ({}));
    let message = `API request failed with status ${response.status}`;
    if (errorBody) {
      if (typeof errorBody.detail === "string") {
        message = errorBody.detail;
      } else if (Array.isArray(errorBody.detail)) {
        message = errorBody.detail.map((e: { msg?: string }) => e.msg || JSON.stringify(e)).join(", ");
      } else if (
        typeof errorBody.detail === "object" &&
        errorBody.detail !== null &&
        typeof errorBody.detail.message === "string"
      ) {
        message = errorBody.detail.message;
      }
    }
    throw new Error(message);
  }

  if (response.status === 204) {
    return null as T;
  }

  return response.json() as Promise<T>;
}

async function fetchDocumentBlob(id: number): Promise<Blob> {
  const token = getStoredToken();
  const response = await fetch(`${API_BASE_URL}/documents/${id}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const message =
      typeof errorBody.detail === "string"
        ? errorBody.detail
        : `Document request failed with status ${response.status}.`;
    throw new Error(message);
  }
  return response.blob();
}

export const api = {
  clients: {
    list: (params?: { q?: string; status?: string; skip?: number; limit?: number }) => {
      const searchParams = new URLSearchParams();
      if (params?.q) searchParams.set("q", params.q);
      if (params?.status && params.status !== "All") searchParams.set("status", params.status);
      if (params?.skip) searchParams.set("skip", String(params.skip));
      if (params?.limit) searchParams.set("limit", String(params.limit));
      const query = searchParams.toString();
      return apiRequest<ClientRecord[]>(`/clients${query ? `?${query}` : ""}`);
    },
    get: (id: string) => apiRequest<ClientDetailRecord>(`/clients/${encodeURIComponent(id)}`),
    create: (payload: {
      id?: string;
      name: string;
      contact?: string;
      email?: string;
      phone?: string;
      address?: string;
      status?: string;
    }) =>
      apiRequest<ClientRecord>("/clients", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: Partial<ClientRecord>) =>
      apiRequest<ClientRecord>(`/clients/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    delete: (id: string) =>
      apiRequest<null>(`/clients/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
  },

  cases: {
    list: (params?: {
      q?: string;
      status?: string;
      case_type?: string;
      priority?: string;
      client_id?: string;
      skip?: number;
      limit?: number;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.q) searchParams.set("q", params.q);
      if (params?.status && params.status !== "All") searchParams.set("status", params.status);
      if (params?.case_type && params.case_type !== "All") searchParams.set("case_type", params.case_type);
      if (params?.priority && params.priority !== "All") searchParams.set("priority", params.priority);
      if (params?.client_id) searchParams.set("client_id", params.client_id);
      if (params?.skip) searchParams.set("skip", String(params.skip));
      if (params?.limit) searchParams.set("limit", String(params.limit));
      const query = searchParams.toString();
      return apiRequest<CaseRecord[]>(`/cases${query ? `?${query}` : ""}`);
    },
    get: (identifier: string | number) =>
      apiRequest<CaseRecord>(`/cases/${encodeURIComponent(String(identifier))}`),
    create: (payload: {
      case_number: string;
      title: string;
      client_id: string;
      case_type?: string;
      court_name?: string;
      status?: string;
      priority?: string;
      assigned_lawyer?: string;
      filing_date?: string;
      next_hearing_date?: string | null;
      description?: string;
    }) =>
      apiRequest<CaseRecord>("/cases", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (identifier: string | number, payload: Partial<CaseRecord>) =>
      apiRequest<CaseRecord>(`/cases/${encodeURIComponent(String(identifier))}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    delete: (identifier: string | number) =>
      apiRequest<null>(`/cases/${encodeURIComponent(String(identifier))}`, {
        method: "DELETE",
      }),
  },

  calendar: {
    list: () => apiRequest("/calendar/events"),
  },

  tasks: {
    list: (params?: {
      q?: string;
      status?: string;
      priority?: string;
      case_id?: string | number;
      client_id?: string;
      skip?: number;
      limit?: number;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.q) searchParams.set("q", params.q);
      if (params?.status && params.status !== "All") searchParams.set("status", params.status);
      if (params?.priority && params.priority !== "All") searchParams.set("priority", params.priority);
      if (params?.case_id) searchParams.set("case_id", String(params.case_id));
      if (params?.client_id) searchParams.set("client_id", params.client_id);
      if (params?.skip) searchParams.set("skip", String(params.skip));
      if (params?.limit) searchParams.set("limit", String(params.limit));
      const query = searchParams.toString();
      return apiRequest<TaskRecord[]>(`/tasks${query ? `?${query}` : ""}`);
    },
    get: (id: number) => apiRequest<TaskRecord>(`/tasks/${id}`),
    create: (payload: {
      title: string;
      description?: string;
      status?: string;
      priority?: string;
      due_date?: string;
      assigned_to?: string;
      case_id?: string | number;
      client_id?: string;
    }) =>
      apiRequest<TaskRecord>("/tasks", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (
      id: number,
      payload: Partial<Omit<TaskRecord, "case_id">> & { case_id?: string | number | null }
    ) =>
      apiRequest<TaskRecord>(`/tasks/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    delete: (id: number) =>
      apiRequest<null>(`/tasks/${id}`, {
        method: "DELETE",
      }),
  },

  documents: {
    list: (params?: {
      q?: string;
      case_id?: string | number;
      client_id?: string;
      document_type?: string;
      file_type?: string;
      skip?: number;
      limit?: number;
    }) => {
      const searchParams = new URLSearchParams();
      if (params?.q) searchParams.set("q", params.q);
      if (params?.case_id) searchParams.set("case_id", String(params.case_id));
      if (params?.client_id) searchParams.set("client_id", params.client_id);
      if (params?.document_type && params.document_type !== "All types") {
        searchParams.set("document_type", params.document_type);
      }
      if (params?.file_type && params.file_type !== "All types") {
        searchParams.set("file_type", params.file_type);
      }
      if (params?.skip) searchParams.set("skip", String(params.skip));
      if (params?.limit) searchParams.set("limit", String(params.limit));
      const query = searchParams.toString();
      return apiRequest<DocumentRecord[]>(`/documents${query ? `?${query}` : ""}`);
    },
    get: (id: number) => apiRequest<DocumentRecord>(`/documents/${id}`),
    upload: (
      file: File,
      metadata?: {
        document_type?: string;
        description?: string;
        case_id?: string | number;
        client_id?: string;
      }
    ) => {
      const formData = new FormData();
      formData.append("file", file);
      if (metadata?.document_type) formData.append("document_type", metadata.document_type);
      if (metadata?.description) formData.append("description", metadata.description);
      if (metadata?.case_id) formData.append("case_id", String(metadata.case_id));
      if (metadata?.client_id) formData.append("client_id", metadata.client_id);

      return apiRequest<DocumentRecord>("/documents/upload", {
        method: "POST",
        body: formData,
      });
    },
    downloadUrl: (id: number) => `${API_BASE_URL}/documents/${id}/download`,
    preview: async (id: number) => URL.createObjectURL(await fetchDocumentBlob(id)),
    download: async (id: number, filename?: string) => {
      const blob = await fetchDocumentBlob(id);
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename || `document-${id}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    },
    delete: (id: number) =>
      apiRequest<null>(`/documents/${id}`, {
        method: "DELETE",
      }),
  },

  ai: {
    getConfigStatus: () => apiRequest<AIConfigStatus>("/ai/config/status"),
    courtOrders: {
      analyze: (payload: { document_id: number; case_id: number }) =>
        apiRequest<CourtOrderAnalyzeResponseRecord>("/ai/court-orders/analyze", {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      approve: (
        documentId: number,
        payload: {
          case_id: number;
          analysis: CourtOrderAnalysisRecord;
          lawyer_confirmed: boolean;
          confirm_next_hearing_date: boolean;
          verified_next_hearing_date?: string | null;
        },
      ) =>
        apiRequest<CourtOrderApprovalResponseRecord>(
          `/ai/court-orders/${documentId}/approve`,
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        ),
    },
    chat: (payload: {
      message: string;
      conversation_id?: number | null;
      case_id?: number | null;
      document_id?: number | null;
    }) =>
      apiRequest<ChatResponseRecord>("/ai/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    conversations: {
      list: () => apiRequest<ConversationRecord[]>("/ai/conversations"),
      get: (id: number) => apiRequest<ConversationDetailRecord>(`/ai/conversations/${id}`),
      delete: (id: number) =>
        apiRequest<null>(`/ai/conversations/${id}`, {
          method: "DELETE",
        }),
    },
    documents: {
      process: (documentId: number) =>
        apiRequest<DocumentProcessingRecord>(`/ai/documents/${documentId}/process`, {
          method: "POST",
        }),
      status: (documentId: number) =>
        apiRequest<DocumentProcessingRecord>(`/ai/documents/${documentId}/status`),
      summarize: (documentId: number, focus?: string) =>
        apiRequest<SummarizeResponseRecord>(`/ai/documents/${documentId}/summarize`, {
          method: "POST",
          body: JSON.stringify(focus ? { focus } : {}),
        }),
      extractDates: (documentId: number) =>
        apiRequest<DateExtractionResponseRecord>(`/ai/documents/${documentId}/extract-dates`, {
          method: "POST",
        }),
    },
  },

  auth: {
    login: (credentials: { email: string; password: string }) =>
      apiRequest<AuthTokenResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      }),
    me: () => apiRequest<UserRecord>("/auth/me"),
    register: (payload: { email: string; full_name: string; password: string; role: string }) =>
      apiRequest<UserRecord>("/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    listUsers: () => apiRequest<UserRecord[]>("/auth/users"),
  },

  whatsapp: {
    getConfig: () => apiRequest<WhatsAppConfigRecord>("/whatsapp/config"),
    testConnection: () =>
      apiRequest<{ success: boolean; message?: string }>("/whatsapp/config/test", {
        method: "POST",
      }),
    listConversations: () => apiRequest<WhatsAppContactRecord[]>("/whatsapp/conversations"),
    getMessages: (contactId: number) =>
      apiRequest<WhatsAppMessageRecord[]>(`/whatsapp/conversations/${contactId}/messages`),
    sendMessage: (payload: {
      contact_id?: number;
      phone_number?: string;
      case_id?: number;
      message_type?: string;
      content: string;
      template_name?: string;
      template_parameters?: string[];
    }) =>
      apiRequest<WhatsAppMessageRecord>("/whatsapp/messages/send", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    listReminders: (status?: string) => {
      const q = status && status !== "All" ? `?status=${encodeURIComponent(status)}` : "";
      return apiRequest<ScheduledReminderRecord[]>(`/whatsapp/reminders${q}`);
    },
    createReminder: (payload: {
      case_id: number;
      client_id: string;
      task_id?: number;
      reminder_type?: string;
      scheduled_for: string;
      message_text: string;
      template_key?: string;
    }) =>
      apiRequest<ScheduledReminderRecord>("/whatsapp/reminders", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    sendReminderNow: (id: number) =>
      apiRequest<ScheduledReminderRecord>(`/whatsapp/reminders/${id}/send-now`, {
        method: "POST",
      }),
    cancelReminder: (id: number) =>
      apiRequest<null>(`/whatsapp/reminders/${id}`, {
        method: "DELETE",
      }),
  },
};
