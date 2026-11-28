import { useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  MessageCircle,
  Plus,
  Send,
  Settings,
  Smartphone,
  Trash2,
  TriangleAlert,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { Button, DemoBadge, EmptyState, Modal, PageHeader, inputClass } from "../components/ui";
import { Link } from "react-router-dom";
import {
  api,
  ScheduledReminderRecord,
  CaseRecord,
  ClientRecord,
  WhatsAppConfigRecord,
} from "../services/api";

export function ReminderCenterPage() {
  const [reminders, setReminders] = useState<ScheduledReminderRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [config, setConfig] = useState<WhatsAppConfigRecord | null>(null);
  const [status, setStatus] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [preview, setPreview] = useState<ScheduledReminderRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Form inputs
  const [formCaseId, setFormCaseId] = useState<string>("");
  const [formType, setFormType] = useState<string>("Upcoming hearing");
  const [formDate, setFormDate] = useState<string>("");

  const loadData = async () => {
    try {
      setLoading(true);
      const [rems, caseRes, clientRes, cfg] = await Promise.all([
        api.whatsapp.listReminders(),
        api.cases.list({ limit: 100 }),
        api.clients.list({ limit: 100 }),
        api.whatsapp.getConfig(),
      ]);
      setReminders(rems);
      setCases(caseRes);
      setClients(clientRes);
      setConfig(cfg);
      if (caseRes.length > 0 && !formCaseId) {
        setFormCaseId(String(caseRes[0].id));
      }
    } catch (err) {
      console.error("Failed to load Reminder Center data", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const visible = useMemo(
    () => reminders.filter((item) => status === "All" || item.status === status),
    [reminders, status],
  );

  const selectedCase = cases.find((c) => String(c.id) === formCaseId);
  const selectedClient = clients.find((cl) => cl.id === selectedCase?.client_id);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || !selectedClient || !formDate) return;

    try {
      setActionLoading("schedule");
      const messageText = `Hello ${selectedClient.contact || selectedClient.name}, this is a reminder regarding case ${selectedCase.case_number} (${selectedCase.title}). Scheduled date: ${formDate.replace("T", " ")}. Please contact your legal team if you need assistance.`;

      const newRem = await api.whatsapp.createReminder({
        case_id: selectedCase.id,
        client_id: selectedClient.id,
        reminder_type: formType,
        scheduled_for: new Date(formDate).toISOString(),
        message_text: messageText,
        template_key: "hearing",
      });

      setReminders((prev) => [newRem, ...prev]);
      setShowForm(false);
      setPreview(newRem);
      setFeedback("Reminder scheduled successfully in backend.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to schedule reminder";
      alert(`Error: ${msg}`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleSendNow = async (reminderId: number) => {
    try {
      setActionLoading(`send-${reminderId}`);
      const updated = await api.whatsapp.sendReminderNow(reminderId);
      setReminders((prev) => prev.map((r) => (r.id === reminderId ? updated : r)));
      if (preview?.id === reminderId) {
        setPreview(updated);
      }
      setFeedback("Reminder dispatched via WhatsApp!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to send reminder";
      alert(`Dispatch notice: ${msg}`);
      loadData();
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancelReminder = async (reminderId: number) => {
    if (!confirm("Are you sure you want to cancel this scheduled reminder?")) return;
    try {
      await api.whatsapp.cancelReminder(reminderId);
      setReminders((prev) => prev.filter((r) => r.id !== reminderId));
      if (preview?.id === reminderId) setPreview(null);
    } catch (err) {
      console.error("Failed to cancel reminder", err);
    }
  };

  const isConnected = Boolean(config?.configured);

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp Reminder Center"
        description="Schedule, dispatch, and review case-specific client reminders."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/settings/integrations/whatsapp"
              className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 shadow-2xs"
            >
              <Settings className="size-4" /> Configure integration
            </Link>
            <Button onClick={() => setShowForm(true)}>
              <Plus className="size-4" /> Schedule reminder
            </Button>
          </div>
        }
      />

      {/* Integration Banner */}
      <div
        className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
          isConnected ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"
        }`}
      >
        <div
          className={`flex size-9 items-center justify-center rounded-lg ${
            isConnected ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
          }`}
        >
          {isConnected ? <CheckCheck className="size-4" /> : <TriangleAlert className="size-4" />}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <p
              className={`text-sm font-semibold ${
                isConnected ? "text-emerald-900" : "text-amber-900"
              }`}
            >
              {isConnected
                ? "Meta WhatsApp Cloud API Connected"
                : "WhatsApp Business API in Demo Mode"}
            </p>
            {!isConnected && <DemoBadge />}
          </div>
          <p
            className={`mt-1 text-xs leading-5 ${
              isConnected ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            {isConnected
              ? "All reminders are dispatched via Meta Cloud API with live delivery checkmarks and 24h window compliance."
              : "Backend reminder scheduler is active. Configure Meta credentials in backend/.env to transmit live WhatsApp messages."}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Summary
          label="Scheduled"
          value={reminders.filter((item) => item.status === "Scheduled").length}
          icon={CalendarClock}
        />
        <Summary
          label="Sent & Delivered"
          value={reminders.filter((item) => item.status === "Sent").length}
          icon={CheckCheck}
        />
        <Summary
          label="Failed / Expired"
          value={reminders.filter((item) => item.status === "Failed").length}
          icon={AlertCircle}
        />
      </div>

      {/* Reminders Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <p className="text-sm font-semibold text-slate-900">Scheduled client messages</p>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 outline-none focus:border-blue-500"
          >
            <option>All</option>
            <option>Scheduled</option>
            <option>Sent</option>
            <option>Simulated</option>
            <option>Failed</option>
            <option>Expired</option>
            <option>Needs Reconciliation</option>
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-12 text-slate-400">
            <Loader2 className="size-6 animate-spin text-blue-600" />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visible.map((reminder) => (
              <div
                key={reminder.id}
                className="grid gap-4 p-5 md:grid-cols-[1.2fr_1fr_170px_110px_auto] md:items-center"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {reminder.client_name || "Client"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{reminder.client_phone || "No phone"}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-700 truncate" title={reminder.case_title || ""}>
                    {reminder.case_title || "Matter"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {reminder.case_number} · {reminder.reminder_type}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-700 font-medium">
                    {new Date(reminder.scheduled_for).toLocaleDateString()}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(reminder.scheduled_for).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
                <StatusBadge status={reminder.status} />
                <div className="flex items-center gap-2 justify-end">
                  {reminder.status === "Scheduled" && (
                    <Button
                      variant="secondary"
                      disabled={actionLoading === `send-${reminder.id}`}
                      onClick={() => handleSendNow(reminder.id)}
                      className="text-xs py-1 h-8"
                    >
                      {actionLoading === `send-${reminder.id}` ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Send className="size-3 mr-1" />
                      )}
                      Send Now
                    </Button>
                  )}
                  <Button variant="secondary" className="text-xs py-1 h-8" onClick={() => setPreview(reminder)}>
                    Preview
                  </Button>
                  {reminder.status === "Scheduled" && (
                    <button
                      onClick={() => handleCancelReminder(reminder.id)}
                      className="text-slate-400 hover:text-red-600 p-1"
                      title="Cancel reminder"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!visible.length && <EmptyState>No reminders match this status.</EmptyState>}
          </div>
        )}
      </section>

      {/* Schedule Modal */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Schedule WhatsApp reminder"
        description="Persisted in backend database and dispatched by the automated worker."
      >
        <form onSubmit={handleSchedule} className="space-y-4 p-5">
          <label className="block text-xs font-medium text-slate-600">
            Related case
            <select
              value={formCaseId}
              onChange={(e) => setFormCaseId(e.target.value)}
              required
              className={inputClass}
            >
              {cases
                .filter((item) => item.status !== "Closed")
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.case_number} · {item.title}
                  </option>
                ))}
            </select>
          </label>

          {selectedClient && (
            <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 border border-slate-100">
              <p>
                <strong>Recipient Client:</strong> {selectedClient.name}
              </p>
              <p>
                <strong>Phone Number:</strong> {selectedClient.phone || "Missing phone"}
              </p>
            </div>
          )}

          <label className="block text-xs font-medium text-slate-600">
            Reminder type
            <select
              value={formType}
              onChange={(e) => setFormType(e.target.value)}
              className={inputClass}
            >
              <option>Upcoming hearing</option>
              <option>Court deadline</option>
              <option>Pending documents</option>
              <option>Client follow-up</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Schedule date and time
            <input
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              required
              type="datetime-local"
              className={inputClass}
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={actionLoading === "schedule" || !formDate}>
              {actionLoading === "schedule" ? "Scheduling..." : "Schedule Reminder"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Message Preview Modal */}
      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title="WhatsApp message details"
        description="Live preview and status from the database."
      >
        {preview && (
          <div className="p-5 space-y-4">
            <div className="rounded-xl bg-[#eefbf3] p-4 border border-emerald-200">
              <div className="mb-2 flex items-center justify-between text-[#147a45]">
                <div className="flex items-center gap-1.5">
                  <MessageCircle className="size-4" />
                  <span className="text-xs font-semibold">WhatsApp Message</span>
                </div>
                <StatusBadge status={preview.status} />
              </div>
              <p className="text-sm leading-6 text-slate-800 whitespace-pre-wrap">
                {preview.message_text}
              </p>
            </div>

            <div className="text-xs text-slate-600 space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-100">
              <p>
                <strong>Recipient:</strong> {preview.client_name} ({preview.client_phone})
              </p>
              <p>
                <strong>Matter:</strong> {preview.case_number} · {preview.case_title}
              </p>
              <p>
                <strong>Scheduled for:</strong> {new Date(preview.scheduled_for).toLocaleString()}
              </p>
              {preview.last_error && (
                <p className="text-red-600 font-medium">
                  <strong>Last Error:</strong> {preview.last_error}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {preview.status === "Scheduled" && (
                <Button
                  onClick={() => handleSendNow(preview.id)}
                  disabled={actionLoading === `send-${preview.id}`}
                  className="gap-1.5"
                >
                  <Send className="size-3.5" /> Send Now
                </Button>
              )}
              <Button variant="secondary" onClick={() => setPreview(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Summary({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
        <Icon className="size-5" />
      </div>
      <div>
        <p className="text-2xl font-bold text-slate-900">{value}</p>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Scheduled: "bg-blue-50 text-blue-700 border-blue-200",
    Processing: "bg-amber-50 text-amber-700 border-amber-200 animate-pulse",
    Sent: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Simulated: "bg-purple-50 text-purple-700 border-purple-300 font-medium",
    Failed: "bg-rose-50 text-rose-700 border-rose-200",
    Cancelled: "bg-slate-100 text-slate-600 border-slate-200",
    Expired: "bg-zinc-100 text-zinc-600 border-zinc-300",
    "Needs Reconciliation": "bg-amber-100 text-amber-900 border-amber-400 font-semibold",
  };
  const displayLabel = status === "Simulated" ? "Simulated (Mock)" : status;
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
        styles[status] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {displayLabel}
    </span>
  );
}
