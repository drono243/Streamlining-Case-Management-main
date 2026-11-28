import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, ChevronRight, Filter, Loader2, Plus, RefreshCw } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Button,
  EmptyState,
  Modal,
  PageHeader,
  SearchInput,
  StatusBadge,
  inputClass,
} from "../components/ui";
import { api, type CaseRecord, type ClientRecord } from "../services/api";
import { formatDate, type Priority } from "../data/demoData";

const initialForm = {
  title: "",
  case_number: "",
  client_id: "",
  court_name: "",
  case_type: "Litigation",
  assigned_lawyer: "Alex Morgan",
  filing_date: "",
  next_hearing_date: "",
  priority: "Medium",
  description: "",
};

export function CasesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [caseList, setCaseList] = useState<CaseRecord[]>([]);
  const [clientOptions, setClientOptions] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");

  const [search, setSearch] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState("All");
  const [type, setType] = useState("All");
  const [priority, setPriority] = useState("All");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchCasesAndClients = async () => {
    setLoading(true);
    setFetchError("");
    try {
      const [casesData, clientsData] = await Promise.all([
        api.cases.list(),
        api.clients.list(),
      ]);
      setCaseList(casesData);
      setClientOptions(clientsData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load cases from server.";
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCasesAndClients();
  }, []);

  const filteredCases = useMemo(() => {
    const query = search.toLowerCase();
    return caseList.filter((item) => {
      const caseNum = item.case_number || String(item.id);
      const clientName = item.client || item.client_name || "";
      const lawyer = item.attorney || item.assigned_lawyer || "";
      const cType = item.type || item.case_type || "";

      const matchesQuery =
        !query ||
        [item.title, clientName, caseNum, lawyer].some((val) =>
          val.toLowerCase().includes(query)
        );

      const matchesStatus = status === "All" || item.status === status;
      const matchesType = type === "All" || cType === type;
      const matchesPriority = priority === "All" || item.priority === priority;

      return matchesQuery && matchesStatus && matchesType && matchesPriority;
    });
  }, [caseList, priority, search, status, type]);

  const update = (field: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const addCase = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");

    if (
      !form.title.trim() ||
      !form.case_number.trim() ||
      !form.client_id ||
      !form.court_name.trim() ||
      !form.filing_date ||
      !form.description.trim()
    ) {
      setFormError("Complete all required fields before saving.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.cases.create({
        case_number: form.case_number.trim(),
        title: form.title.trim(),
        client_id: form.client_id,
        court_name: form.court_name.trim(),
        case_type: form.case_type,
        assigned_lawyer: form.assigned_lawyer,
        filing_date: form.filing_date,
        next_hearing_date: form.next_hearing_date || null,
        priority: form.priority,
        description: form.description.trim(),
        status: "Active",
      });

      setShowForm(false);
      setForm(initialForm);
      setSuccess(`Case ${created.case_number} was created successfully.`);
      window.setTimeout(() => setSuccess(""), 4000);

      // Refresh real API data from backend
      await fetchCasesAndClients();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create case.";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cases"
        description="Manage active matters, hearings, and case responsibility."
        action={
          <Button onClick={() => setShowForm(true)}>
            <Plus className="size-4" /> New case
          </Button>
        }
      />

      {success && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          <Check className="size-4" />
          {success}
        </div>
      )}

      {fetchError && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
          <Button variant="secondary" onClick={fetchCasesAndClients} className="h-8 px-2.5 text-xs">
            <RefreshCw className="mr-1 size-3" /> Retry
          </Button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 xl:flex-row xl:items-center">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              value ? setParams({ q: value }) : setParams({});
            }}
            placeholder="Search case number, title, client..."
            className="w-full xl:max-w-sm"
          />
          <div className="flex flex-wrap items-center gap-2 xl:ml-auto">
            <Filter className="size-4 text-slate-400" />
            <FilterSelect
              value={status}
              onChange={setStatus}
              options={["All", "Active", "Pending", "Closed"]}
              label="status"
            />
            <FilterSelect
              value={type}
              onChange={setType}
              options={["All", "Corporate", "Litigation", "Employment", "Real Estate", "IP"]}
              label="type"
            />
            <FilterSelect
              value={priority}
              onChange={setPriority}
              options={["All", "High", "Medium", "Low"]}
              label="priority"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center p-12 text-sm text-slate-500">
              <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
              Loading cases from backend...
            </div>
          ) : (
            <table className="w-full min-w-[1120px] text-left">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Case number</th>
                  <th className="px-4 py-3">Case title</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Assigned lawyer</th>
                  <th className="px-4 py-3">Next hearing</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCases.map((item) => {
                  const caseNum = item.case_number || String(item.id);
                  const clientName = item.client || item.client_name || "—";
                  const cType = item.type || item.case_type;
                  const lawyer = item.attorney || item.assigned_lawyer;
                  const hearing = item.nextHearing || item.next_hearing_date;

                  return (
                    <tr
                      key={item.id}
                      onClick={() => navigate(`/cases/${caseNum}`)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-5 py-4 text-xs font-semibold text-blue-700">{caseNum}</td>
                      <td className="px-4 py-4 text-sm font-medium text-slate-900">{item.title}</td>
                      <td className="px-4 py-4 text-sm text-slate-600">{clientName}</td>
                      <td className="px-4 py-4 text-sm text-slate-600">{cType}</td>
                      <td className="px-4 py-4">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-4">
                        <PriorityBadge priority={item.priority as Priority} />
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-600">{lawyer}</td>
                      <td className="px-4 py-4 text-sm text-slate-600">
                        {hearing ? formatDate(hearing) : "—"}
                      </td>
                      <td className="pr-4">
                        <ChevronRight className="size-4 text-slate-400" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {!loading && !filteredCases.length && (
            <EmptyState>No cases match the selected filters.</EmptyState>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <span>
            Showing {filteredCases.length} of {caseList.length} cases
          </span>
          <span>Live records from FastAPI backend</span>
        </div>
      </section>

      <Modal
        open={showForm}
        onClose={() => {
          if (!submitting) {
            setShowForm(false);
            setFormError("");
          }
        }}
        title="New case"
        description="Required fields are marked with an asterisk. Saved directly to the database."
        size="lg"
      >
        <form onSubmit={addCase}>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Case title *">
              <input
                required
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
                className={inputClass}
                placeholder="e.g. Acme Corp v. Global Ltd"
              />
            </Field>
            <Field label="Case number *">
              <input
                required
                value={form.case_number}
                onChange={(e) => update("case_number", e.target.value.toUpperCase())}
                className={inputClass}
                placeholder="CM-2026-050"
              />
            </Field>
            <Field label="Client *">
              <select
                required
                value={form.client_id}
                onChange={(e) => update("client_id", e.target.value)}
                className={inputClass}
              >
                <option value="">Select client</option>
                {clientOptions.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name} ({client.id})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Court name *">
              <input
                required
                value={form.court_name}
                onChange={(e) => update("court_name", e.target.value)}
                className={inputClass}
                placeholder="e.g. San Francisco Superior Court"
              />
            </Field>
            <Field label="Case type">
              <select
                value={form.case_type}
                onChange={(e) => update("case_type", e.target.value)}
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
                value={form.assigned_lawyer}
                onChange={(e) => update("assigned_lawyer", e.target.value)}
                className={inputClass}
              >
                <option>Alex Morgan</option>
                <option>Priya Shah</option>
                <option>Jordan Lee</option>
              </select>
            </Field>
            <Field label="Filing date *">
              <input
                required
                type="date"
                value={form.filing_date}
                onChange={(e) => update("filing_date", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Next hearing date">
              <input
                type="date"
                value={form.next_hearing_date}
                onChange={(e) => update("next_hearing_date", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Priority">
              <select
                value={form.priority}
                onChange={(e) => update("priority", e.target.value)}
                className={inputClass}
              >
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </Field>
            <Field label="Case description *" className="sm:col-span-2">
              <textarea
                required
                value={form.description}
                onChange={(e) => update("description", e.target.value)}
                rows={4}
                className={`${inputClass} h-auto py-3`}
                placeholder="Summary of the matter, causes of action, or scope of engagement..."
              />
            </Field>
            {formError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-700 sm:col-span-2">
                <AlertCircle className="size-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => setShowForm(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Saving...
                </>
              ) : (
                "Create case"
              )}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function FilterSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  label: string;
}) {
  return (
    <select
      aria-label={`Filter by ${label}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none focus:border-blue-500"
    >
      {options.map((item) => (
        <option key={item}>{item}</option>
      ))}
    </select>
  );
}

function PriorityBadge({ priority }: { priority: Priority }) {
  const styles =
    priority === "High"
      ? "bg-rose-50 text-rose-700"
      : priority === "Medium"
        ? "bg-amber-50 text-amber-700"
        : "bg-slate-100 text-slate-600";
  return <span className={`rounded-full px-2 py-1 text-xs font-medium ${styles}`}>{priority}</span>;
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
