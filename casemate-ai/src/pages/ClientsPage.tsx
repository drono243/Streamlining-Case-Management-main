import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, ChevronRight, Loader2, Mail, Plus, RefreshCw, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, EmptyState, PageHeader, SearchInput, StatusBadge } from "../components/ui";
import { api, type ClientRecord } from "../services/api";

export function ClientsPage() {
  const navigate = useNavigate();

  const [clientList, setClientList] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");

  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState("");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const fetchClients = async () => {
    setLoading(true);
    setFetchError("");
    try {
      const data = await api.clients.list();
      setClientList(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load clients from server.";
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, []);

  const filteredClients = useMemo(() => {
    const query = search.toLowerCase();
    return clientList.filter(
      (client) =>
        (!query ||
          [client.name, client.contact, client.email, client.phone, client.id].some((value) =>
            (value || "").toLowerCase().includes(query)
          )) &&
        (status === "All" || client.status === status)
    );
  }, [clientList, search, status]);

  const addClient = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");

    if (!name.trim()) {
      setFormError("Client name is required.");
      return;
    }

    setSubmitting(true);
    try {
      const newClient = await api.clients.create({
        name: name.trim(),
        contact: name.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        address: "Not provided",
        status: "Active",
      });

      setName("");
      setEmail("");
      setPhone("");
      setShowForm(false);
      setSuccess(`Client ${newClient.name} (${newClient.id}) was registered successfully.`);
      window.setTimeout(() => setSuccess(""), 4000);

      // Refresh real API data from backend
      await fetchClients();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to register client.";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clients"
        description="Manage client contacts and their active matters."
        action={
          <Button onClick={() => setShowForm((value) => !value)}>
            <Plus className="size-4" /> {showForm ? "Close form" : "Add client"}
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
          <Button variant="secondary" onClick={fetchClients} className="h-8 px-2.5 text-xs">
            <RefreshCw className="mr-1 size-3" /> Retry
          </Button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={addClient}
          className="grid gap-4 rounded-xl border border-blue-200 bg-blue-50/40 p-5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
        >
          <label className="text-xs font-medium text-slate-600">
            Client name *
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500"
              placeholder="Full name or company"
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Phone number
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500"
              placeholder="+1 (555) 000-0000"
            />
          </label>
          <label className="text-xs font-medium text-slate-600">
            Email address
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-2 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500"
              placeholder="client@example.com"
            />
          </label>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="mr-1 size-3.5 animate-spin" /> Saving...
              </>
            ) : (
              "Save client"
            )}
          </Button>

          {formError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 sm:col-span-4">
              <AlertCircle className="size-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
        </form>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search clients by name, email, phone, ID..."
            className="w-full sm:max-w-sm"
          />
          <select
            aria-label="Filter clients by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none sm:ml-auto"
          >
            <option>All</option>
            <option>Active</option>
            <option>Inactive</option>
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-12 text-sm text-slate-500">
            <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
            Loading client directory from backend...
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredClients.map((client) => {
              const mattersCount = client.matters_count ?? 0;
              return (
                <button
                  key={client.id}
                  onClick={() => navigate(`/clients/${client.id}`)}
                  className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-4 text-left hover:bg-slate-50 md:grid-cols-[auto_1.2fr_1.4fr_90px_90px_auto] lg:grid-cols-[auto_1.2fr_1.4fr_150px_90px_90px_auto]"
                >
                  <div className="flex size-10 items-center justify-center rounded-full bg-blue-50 font-semibold text-blue-700">
                    <UserRound className="size-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-slate-900">{client.name}</p>
                      <span className="text-[11px] font-semibold text-slate-400">({client.id})</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{client.contact || client.name}</p>
                  </div>
                  <p className="hidden items-center gap-1.5 text-sm text-slate-600 md:flex">
                    <Mail className="size-3.5 text-slate-400" />
                    {client.email || "—"}
                  </p>
                  <p className="hidden text-sm text-slate-600 lg:block">{client.phone || "—"}</p>
                  <p className="hidden text-sm text-slate-600 md:block">{mattersCount} matter{mattersCount === 1 ? "" : "s"}</p>
                  <span className="hidden md:block">
                    <StatusBadge status={client.status} />
                  </span>
                  <ChevronRight className="size-4 text-slate-400" />
                </button>
              );
            })}
            {filteredClients.length === 0 && <EmptyState>No clients match your search.</EmptyState>}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <span>
            Showing {filteredClients.length} of {clientList.length} clients
          </span>
          <span>Live records from FastAPI backend</span>
        </div>
      </section>
    </div>
  );
}
