import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clipboard,
  ExternalLink,
  MessageCircle,
  PlugZap,
  Save,
  TestTube2,
  Unplug,
  Loader2,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button, DemoBadge, PageHeader, inputClass } from "../components/ui";
import { api, WhatsAppConfigRecord } from "../services/api";

type Feedback = { type: "success" | "error"; message: string } | null;
type TemplateKey = "hearing" | "deadline" | "status" | "documents";

const initialTemplates: Record<TemplateKey, string> = {
  hearing:
    "Hello {{client_name}}, this is a reminder that your hearing for case {{case_number}} is scheduled for {{hearing_date}} at {{hearing_time}} at {{court_name}}. Please contact your lawyer if you need assistance.",
  deadline:
    "Hello {{client_name}}, an important deadline for case {{case_number}} is approaching. Please contact your lawyer if you have any questions.",
  status:
    "Hello {{client_name}}, there is a new status update for case {{case_number}}. Please contact your legal team for details.",
  documents:
    "Hello {{client_name}}, documents are still required for case {{case_number}}. Please contact your lawyer if you need assistance.",
};

const templateLabels: Record<TemplateKey, string> = {
  hearing: "Hearing reminder",
  deadline: "Deadline reminder",
  status: "Case status update",
  documents: "Document request",
};

const placeholders = [
  "{{client_name}}",
  "{{case_number}}",
  "{{hearing_date}}",
  "{{hearing_time}}",
  "{{court_name}}",
];

export function WhatsAppSettingsPage() {
  const navigate = useNavigate();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [config, setConfig] = useState<WhatsAppConfigRecord | null>(null);
  const [testing, setTesting] = useState(false);
  const [account, setAccount] = useState({
    phone: "",
    phoneNumberId: "",
    businessAccountId: "",
    accessToken: "",
    webhookUrl: "",
    verifyToken: "",
  });
  const [reminderSettings, setReminderSettings] = useState({
    enabled: false,
    hearing: true,
    deadline: true,
    followUp: true,
    documents: true,
  });
  const [templates, setTemplates] = useState(initialTemplates);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateKey>("hearing");

  // Load real backend configuration on mount
  useEffect(() => {
    let isMounted = true;
    api.whatsapp
      .getConfig()
      .then((cfg) => {
        if (!isMounted) return;
        setConfig(cfg);
        setAccount((prev) => ({
          ...prev,
          phoneNumberId: cfg.phone_number_id || "",
          businessAccountId: cfg.business_account_id || "",
          webhookUrl: cfg.webhook_url || "",
        }));
      })
      .catch((err) => {
        console.error("Failed to fetch WhatsApp config", err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const preview = useMemo(() => {
    const values: Record<string, string> = {
      "{{client_name}}": "Dana Walsh",
      "{{case_number}}": "CM-2026-041",
      "{{hearing_date}}": "June 18, 2026",
      "{{hearing_time}}": "9:30 AM",
      "{{court_name}}": "San Francisco Superior Court",
    };
    return Object.entries(values).reduce(
      (message, [placeholder, value]) => message.split(placeholder).join(value),
      templates[selectedTemplate],
    );
  }, [selectedTemplate, templates]);

  const updateAccount = (field: keyof typeof account, value: string) =>
    setAccount((current) => ({ ...current, [field]: value }));

  const saveConfiguration = (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback({
      type: "error",
      message:
        "These fields are not saved by the app. Configure WhatsApp credentials in backend/.env, restart the backend, then test the connection.",
    });
  };

  const testConnection = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await api.whatsapp.testConnection();
      if (res.success) {
        setFeedback({
          type: "success",
          message: "Meta Graph API connection verified successfully with active Phone Number ID.",
        });
      } else {
        setFeedback({
          type: "error",
          message: res.message || "Connection check failed.",
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Connection failed.";
      setFeedback({
        type: "error",
        message: `${msg} (Configure real credentials in backend/.env to connect to Meta).`,
      });
    } finally {
      setTesting(false);
    }
  };

  const disconnect = () => {
    setAccount({
      phone: "",
      phoneNumberId: "",
      businessAccountId: "",
      accessToken: "",
      webhookUrl: config?.webhook_url || "",
      verifyToken: "",
    });
    setReminderSettings((current) => ({ ...current, enabled: false }));
    setFeedback({
      type: "success",
      message: "Local display fields cleared.",
    });
  };

  const copyWebhook = async () => {
    const url = account.webhookUrl || config?.webhook_url || "";
    if (!url.trim()) {
      setFeedback({ type: "error", message: "Webhook URL not generated." });
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setFeedback({ type: "success", message: "Webhook URL copied to clipboard." });
    } catch {
      setFeedback({ type: "error", message: "Clipboard access was unavailable." });
    }
  };

  const isConnected = Boolean(config?.enabled && config?.configured);

  return (
    <div className="space-y-6">
      <button
        onClick={() => navigate("/settings")}
        className="flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700"
      >
        <ArrowLeft className="size-4" /> Back to settings
      </button>
      <PageHeader
        title="WhatsApp Business"
        description="Configure secure account credentials, automated reminders, and message templates."
        action={
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                isConnected
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {isConnected ? "Connected (Live)" : "Not Configured"}
            </span>
            {!isConnected && <DemoBadge />}
          </div>
        }
      />

      {/* Integration Notice */}
      <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
          <MessageCircle className="size-4" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-blue-900">
            Official Meta WhatsApp Business Cloud API
          </p>
          <p className="mt-1 text-xs leading-5 text-blue-700">
            Graph API {config?.api_version || "v21.0"} integration with signed webhooks and
            24-hour messaging policy. Inbound text messages receive AI auto-replies when
            WhatsApp and the AI provider are configured.
          </p>
        </div>
        <Link
          to="/reminders"
          className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-blue-300 bg-white px-3 text-xs font-medium text-blue-800 hover:bg-blue-50 shadow-2xs"
        >
          Open Reminder Center <ExternalLink className="size-3.5" />
        </Link>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedback.type === "success" ? (
            <Check className="size-4" />
          ) : (
            <PlugZap className="size-4" />
          )}
          {feedback.message}
        </div>
      )}

      <form onSubmit={saveConfiguration} className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <SectionHeader
            title="Account configuration"
            description="Stored securely in backend environment variables. Never exposed to browser or client JavaScript."
          />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <Field label="WhatsApp Business phone number">
              <input
                type="tel"
                autoComplete="tel"
                value={account.phone}
                onChange={(event) => updateAccount("phone", event.target.value)}
                placeholder="+1 (415) 555-0182"
                className={inputClass}
              />
            </Field>
            <Field label="Phone Number ID">
              <input
                value={account.phoneNumberId}
                onChange={(event) => updateAccount("phoneNumberId", event.target.value)}
                placeholder={config?.phone_number_id || "Provided by Meta App Dashboard"}
                className={inputClass}
              />
            </Field>
            <Field label="WhatsApp Business Account ID">
              <input
                value={account.businessAccountId}
                onChange={(event) => updateAccount("businessAccountId", event.target.value)}
                placeholder={config?.business_account_id || "Provided by Meta Business Suite"}
                className={inputClass}
              />
            </Field>
            <Field label="System User Access Token">
              <input
                type="password"
                autoComplete="new-password"
                value={account.accessToken}
                onChange={(event) => updateAccount("accessToken", event.target.value)}
                placeholder="•••••••••••••••• (Stored in backend/.env)"
                className={inputClass}
              />
            </Field>
            <Field label="Backend Webhook URL">
              <div className="flex gap-2">
                <input
                  readOnly
                  value={account.webhookUrl || config?.webhook_url || ""}
                  className={`${inputClass} bg-slate-50`}
                />
                <Button type="button" variant="secondary" onClick={copyWebhook}>
                  <Clipboard className="size-4" /> Copy
                </Button>
              </div>
              {(account.webhookUrl || config?.webhook_url || "").match(/localhost|127\.0\.0\.1/) && (
                <p className="mt-1.5 text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200 leading-relaxed">
                  <strong>Notice:</strong> Localhost callback URL detected. Meta WhatsApp Cloud API requires a publicly accessible HTTPS callback URL with a valid SSL/TLS certificate. To receive live webhooks in development, route traffic through a secure tunnel (e.g. <code>ngrok http 8001</code> or <code>cloudflared</code>) and configure the resulting HTTPS URL in <code>backend/.env</code>.
                </p>
              )}
            </Field>
            <Field label="Webhook Verify Token">
              <input
                type="text"
                value={account.verifyToken}
                onChange={(event) => updateAccount("verifyToken", event.target.value)}
                placeholder="Configured in backend/.env"
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={disconnect}>
                <Unplug className="size-4" /> Clear fields
              </Button>
              <Button type="button" variant="secondary" disabled={testing} onClick={testConnection}>
                {testing ? <Loader2 className="size-4 animate-spin" /> : <TestTube2 className="size-4" />}
                Test connection
              </Button>
            </div>
            <Button type="submit">
              <Save className="size-4" /> Save configuration
            </Button>
          </div>
        </section>

        {/* Templates Section */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <SectionHeader
            title="Approved Meta message templates"
            description="Templates can be dispatched at any time, even when the 24-hour customer window is closed."
          />
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(templateLabels) as TemplateKey[]).map((key) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSelectedTemplate(key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    selectedTemplate === key
                      ? "bg-blue-700 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {templateLabels[key]}
                </button>
              ))}
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1">
                Template Body Text
              </label>
              <textarea
                rows={3}
                value={templates[selectedTemplate]}
                onChange={(e) =>
                  setTemplates((prev) => ({ ...prev, [selectedTemplate]: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 p-3 text-xs leading-5 text-slate-800 outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div className="rounded-lg bg-[#eefbf3] p-4 border border-emerald-200">
              <div className="mb-2 flex items-center gap-2 text-emerald-800">
                <MessageCircle className="size-4" />
                <span className="text-xs font-semibold">Live Preview</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-800">{preview}</p>
            </div>
          </div>
        </section>
      </form>
    </div>
  );
}

function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="border-b border-slate-200 px-5 py-4">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="text-xs font-medium text-slate-600 block space-y-1.5">
      <span>{label}</span>
      {children}
    </label>
  );
}
