import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  CheckSquare,
  Clock3,
  FileText,
  Loader2,
  Mail,
  MapPin,
  MessageSquareText,
  Pencil,
  Phone,
  Trash2,
  Upload,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, DemoBadge, EmptyState, Modal, StatusBadge, inputClass } from "../components/ui";
import { api, type CaseRecord, type ClientRecord } from "../services/api";
import {
  activity,
  calendarEvents,
  communications,
  documents,
  formatDate,
  reminders,
  tasks,
} from "../data/demoData";

type Action = "edit" | "delete" | "hearing" | "task" | "reminder" | "message" | null;

export function CaseDetailPage() {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [selectedCase, setSelectedCase] = useState<CaseRecord | null>(null);
  const [client, setClient] = useState<ClientRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");

  const [action, setAction] = useState<Action>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [editForm, setEditForm] = useState({
    title: "",
    court_name: "",
    status: "Active",
    priority: "Medium",
    case_type: "Litigation",
    assigned_lawyer: "Alex Morgan",
    next_hearing_date: "",
    description: "",
  });

  const fetchCaseDetails = async () => {
    if (!caseId) return;
    setLoading(true);
    setFetchError("");
    try {
      const data = await api.cases.get(caseId);
      setSelectedCase(data);
      setEditForm({
        title: data.title,
        court_name: data.court_name || data.court || "",
        status: data.status,
        priority: data.priority,
        case_type: data.case_type || data.type || "Litigation",
        assigned_lawyer: data.assigned_lawyer || data.attorney || "Alex Morgan",
        next_hearing_date: data.next_hearing_date || data.nextHearing || "",
        description: data.description || "",
      });

      // Fetch client info if client_id exists
      if (data.client_id) {
        try {
          const clientData = await api.clients.get(data.client_id);
          setClient(clientData);
        } catch {
          // If client fetch fails, fallback to client_name on case
          setClient({
            id: data.client_id,
            name: data.client_name || data.client || "Client",
            status: "Active",
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Case "${caseId}" not found.`;
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCaseDetails();
  }, [caseId]);

  const caseEvents = calendarEvents.filter((item) => item.caseId === caseId);
  const caseDocuments = documents.filter((item) => item.caseId === caseId);
  const caseTasks = tasks.filter((item) => item.caseId === caseId);
  const caseReminders = reminders.filter((item) => item.caseId === caseId);
  const caseMessages = communications.filter((item) => item.caseId === caseId);
  const timeline = useMemo(() => activity.filter((item) => item.caseId === caseId), [caseId]);

  const handleEditCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseId) return;
    setSubmitting(true);
    try {
      const updated = await api.cases.update(caseId, {
        title: editForm.title.trim(),
        court_name: editForm.court_name.trim(),
        status: editForm.status,
        priority: editForm.priority,
        case_type: editForm.case_type,
        assigned_lawyer: editForm.assigned_lawyer,
        next_hearing_date: editForm.next_hearing_date || null,
        description: editForm.description.trim(),
      });
      setSelectedCase(updated);
      setAction(null);
      setFeedback("Case updated successfully in backend database.");
      window.setTimeout(() => setFeedback(""), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update case.";
      setFeedback(`Error: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCase = async () => {
    if (!caseId) return;
    setSubmitting(true);
    try {
      await api.cases.delete(caseId);
      navigate("/cases");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete case.";
      setFeedback(`Error: ${msg}`);
      setSubmitting(false);
    }
  };

  const completeSimulationAction = (event: React.FormEvent, message: string) => {
    event.preventDefault();
    setAction(null);
    setFeedback(`${message} saved in frontend demo state.`);
    window.setTimeout(() => setFeedback(""), 3500);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-16 text-sm text-slate-500">
        <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
        Loading case details from database...
      </div>
    );
  }

  if (fetchError || !selectedCase) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8">
        <EmptyState>
          {fetchError || "Case not found."}{" "}
          <Link className="font-medium text-blue-700" to="/cases">
            Return to cases
          </Link>
        </EmptyState>
      </div>
    );
  }

  const caseNum = selectedCase.case_number || String(selectedCase.id);
  const clientName = client?.name || selectedCase.client || selectedCase.client_name || "Client";
  const lawyer = selectedCase.attorney || selectedCase.assigned_lawyer;
  const courtName = selectedCase.court || selectedCase.court_name || "—";
  const cType = selectedCase.type || selectedCase.case_type;
  const filing = selectedCase.filingDate || selectedCase.filing_date;
  const hearing = selectedCase.nextHearing || selectedCase.next_hearing_date;

  const actions = [
    { label: "Edit case", icon: Pencil, action: "edit" as Action },
    { label: "Add hearing", icon: CalendarPlus, action: "hearing" as Action },
    { label: "Upload document", icon: Upload, action: null, upload: true },
    { label: "Create task", icon: CheckSquare, action: "task" as Action },
    { label: "Schedule reminder", icon: Clock3, action: "reminder" as Action },
    { label: "Send client update", icon: MessageSquareText, action: "message" as Action },
  ];

  return (
    <div className="space-y-6">
      <input
        ref={fileRef}
        type="file"
        accept=".pdf,.docx,.xlsx"
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.[0])
            setFeedback(`${event.target.files[0].name} added to this case in frontend demo state.`);
        }}
      />

      <div>
        <button
          onClick={() => navigate("/cases")}
          className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700"
        >
          <ArrowLeft className="size-4" /> Back to cases
        </button>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-blue-700">{caseNum}</span>
              <StatusBadge status={selectedCase.status} />
              <span
                className={`rounded-full px-2 py-1 text-xs font-medium ${
                  selectedCase.priority === "High"
                    ? "bg-rose-50 text-rose-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {selectedCase.priority} priority
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
              {selectedCase.title}
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">
              {selectedCase.description || "No description provided."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setAction("edit")}>
              <Pencil className="size-4" /> Edit case
            </Button>
            <Button
              variant="secondary"
              onClick={() => setAction("delete")}
              className="border-rose-200 text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.startsWith("Error")
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.startsWith("Error") ? <AlertCircle className="size-4" /> : <CheckSquare className="size-4" />}
          {feedback}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {actions.map(({ label, icon: Icon, action: nextAction, upload }) => (
          <button
            key={label}
            onClick={() => (upload ? fileRef.current?.click() : setAction(nextAction))}
            className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-3 text-xs font-medium text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-800"
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white">
            <SectionTitle title="Case overview" />
            <div className="grid gap-x-8 gap-y-5 p-5 sm:grid-cols-2">
              <Info label="Client" value={clientName} />
              <Info label="Assigned lawyer" value={lawyer} />
              <Info label="Court" value={courtName} />
              <Info label="Case type" value={cType} />
              <Info label="Filing date" value={filing ? formatDate(filing) : "—"} />
              <Info
                label="Next hearing"
                value={hearing ? formatDate(hearing) : "No hearing scheduled"}
              />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <SectionTitle title="Upcoming hearings & events" />
            <div className="divide-y divide-slate-100">
              {caseEvents.map((event) => (
                <div key={event.id} className="flex gap-4 p-5">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-sm font-semibold text-blue-700">
                    {event.date.slice(8, 10)}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{event.title}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {event.time} · {event.location}
                    </p>
                  </div>
                </div>
              ))}
              {!caseEvents.length && (
                <p className="p-5 text-sm text-slate-400">No scheduled hearings or events.</p>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <SectionTitle title="Activity & audit history" />
            <div className="divide-y divide-slate-100">
              {timeline.map((item) => (
                <div key={item.id} className="p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <span className="text-xs text-slate-400">{item.date}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{item.detail}</p>
                </div>
              ))}
              {!timeline.length && (
                <p className="p-5 text-sm text-slate-400">No activity recorded for this matter.</p>
              )}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white">
            <SectionTitle title="Client contact" />
            <div className="space-y-3 p-5">
              <p className="font-medium text-slate-900">{client?.contact || clientName}</p>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <Mail className="size-4" />
                {client?.email || "No email on file"}
              </p>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <Phone className="size-4" />
                {client?.phone || "No phone on file"}
              </p>
              <p className="flex items-center gap-2 text-sm text-slate-500">
                <MapPin className="size-4" />
                {client?.address || "No address on file"}
              </p>
              {client && (
                <Link
                  to={`/clients/${client.id}`}
                  className="inline-block pt-1 text-xs font-medium text-blue-700 hover:underline"
                >
                  View client profile →
                </Link>
              )}
            </div>
          </section>

          <CompactList
            title="Pending tasks"
            items={caseTasks
              .filter((item) => !item.done)
              .map((item) => ({ title: item.title, meta: `${item.assignee} · ${item.due}` }))}
          />
          <CompactList
            title="Related documents"
            items={caseDocuments.map((item) => ({
              title: item.name,
              meta: `${item.type} · ${item.modified}`,
            }))}
            icon={FileText}
          />
          <CompactList
            title="Reminder history"
            items={caseReminders.map((item) => ({
              title: item.type,
              meta: `${item.status} · ${item.scheduledAt}`,
            }))}
          />
          <CompactList
            title="Client communications"
            items={caseMessages.map((item) => ({
              title: item.summary,
              meta: `${item.channel} · ${item.date}`,
            }))}
          />
        </div>
      </div>

      {/* Edit Case Modal (Connected to PUT /api/cases/{id}) */}
      <Modal
        open={action === "edit"}
        onClose={() => setAction(null)}
        title={`Edit Case ${caseNum}`}
        description="Updates are persisted directly into the backend database."
        size="lg"
      >
        <form onSubmit={handleEditCase}>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Case title *">
              <input
                required
                value={editForm.title}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Court name">
              <input
                value={editForm.court_name}
                onChange={(e) => setEditForm({ ...editForm, court_name: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Case status">
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className={inputClass}
              >
                <option>Active</option>
                <option>Pending</option>
                <option>Closed</option>
              </select>
            </Field>
            <Field label="Priority">
              <select
                value={editForm.priority}
                onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                className={inputClass}
              >
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </Field>
            <Field label="Case type">
              <select
                value={editForm.case_type}
                onChange={(e) => setEditForm({ ...editForm, case_type: e.target.value })}
                className={inputClass}
              >
                <option>Litigation</option>
                <option>Corporate</option>
                <option>Employment</option>
                <option>Real Estate</option>
                <option>IP</option>
              </select>
            </Field>
            <Field label="Assigned lawyer">
              <select
                value={editForm.assigned_lawyer}
                onChange={(e) => setEditForm({ ...editForm, assigned_lawyer: e.target.value })}
                className={inputClass}
              >
                <option>Alex Morgan</option>
                <option>Priya Shah</option>
                <option>Jordan Lee</option>
              </select>
            </Field>
            <Field label="Next hearing date">
              <input
                type="date"
                value={editForm.next_hearing_date}
                onChange={(e) => setEditForm({ ...editForm, next_hearing_date: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <textarea
                rows={3}
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className={`${inputClass} h-auto py-3`}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
            <Button type="button" variant="secondary" onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal (Connected to DELETE /api/cases/{id}) */}
      <Modal
        open={action === "delete"}
        onClose={() => setAction(null)}
        title="Delete Case"
        description={`Are you sure you want to delete ${caseNum}? This will permanently remove this matter from the database.`}
      >
        <div className="p-5">
          <p className="text-sm text-slate-600">
            This action cannot be undone. All database records associated with case{" "}
            <strong>{caseNum}</strong> will be removed.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleDeleteCase}
              disabled={submitting}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              {submitting ? "Deleting..." : "Permanently Delete Case"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Action Dialog for simulation features (hearings, tasks, reminders, messages) */}
      <ActionDialog
        action={action !== "edit" && action !== "delete" ? action : null}
        caseNumber={caseNum}
        clientName={clientName}
        onClose={() => setAction(null)}
        onSubmit={completeSimulationAction}
      />
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return (
    <div className="border-b border-slate-200 px-5 py-4">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1.5 text-sm font-medium text-slate-800">{value}</p>
    </div>
  );
}

function CompactList({
  title,
  items,
  icon: Icon = Clock3,
}: {
  title: string;
  items: { title: string; meta: string }[];
  icon?: typeof Clock3;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <SectionTitle title={title} />
      <div className="divide-y divide-slate-100">
        {items.map((item, index) => (
          <div key={`${item.title}-${index}`} className="flex gap-3 p-4">
            <Icon className="mt-0.5 size-4 shrink-0 text-slate-400" />
            <div>
              <p className="text-xs font-medium leading-5 text-slate-800">{item.title}</p>
              <p className="mt-1 text-[11px] text-slate-400">{item.meta}</p>
            </div>
          </div>
        ))}
        {!items.length && <p className="p-4 text-xs text-slate-400">No records for this case.</p>}
      </div>
    </section>
  );
}

function ActionDialog({
  action,
  caseNumber,
  clientName,
  onClose,
  onSubmit,
}: {
  action: Action;
  caseNumber: string;
  clientName: string;
  onClose: () => void;
  onSubmit: (event: React.FormEvent, message: string) => void;
}) {
  const titles = {
    edit: "Edit case",
    delete: "Delete case",
    hearing: "Add hearing",
    task: "Create task",
    reminder: "Schedule reminder",
    message: "Send client update",
  };
  if (!action || action === "edit" || action === "delete") return null;
  const isMessage = action === "message";

  return (
    <Modal
      open
      title={titles[action]}
      onClose={onClose}
      description={
        isMessage
          ? "Demo mode — no external message will be delivered."
          : `Simulated event for matter ${caseNumber}.`
      }
    >
      <form onSubmit={(event) => onSubmit(event, titles[action])} className="space-y-4 p-5">
        {isMessage && (
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">Recipient: {clientName}</p>
            <DemoBadge />
          </div>
        )}
        <label className="block text-xs font-medium text-slate-600">
          {action === "hearing"
            ? "Hearing title"
            : action === "task"
              ? "Task title"
              : action === "reminder"
                ? "Reminder type"
                : "Message"}
          {isMessage ? (
            <textarea
              required
              defaultValue={`Hello ${clientName}, here is an update regarding case ${caseNumber}.`}
              rows={5}
              className={`${inputClass} h-auto py-3`}
            />
          ) : (
            <input required className={inputClass} />
          )}
        </label>
        {!isMessage && (
          <label className="block text-xs font-medium text-slate-600">
            Date and time
            <input required type="datetime-local" className={inputClass} />
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{isMessage ? "Simulate send" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`text-xs font-medium text-slate-600 ${className}`}>
      {label}
      {children}
    </label>
  );
}
