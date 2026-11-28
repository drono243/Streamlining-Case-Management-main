import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  BriefcaseBusiness,
  CheckSquare,
  FileText,
  Loader2,
  Mail,
  MapPin,
  MessageSquareText,
  Pencil,
  Phone,
  Trash2,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState, Modal, PageHeader, StatusBadge, inputClass } from "../components/ui";
import { api, type ClientDetailRecord } from "../services/api";
import { activity, communications, documents } from "../data/demoData";

export function ClientDetailPage() {
  const { clientId } = useParams();
  const navigate = useNavigate();

  const [client, setClient] = useState<ClientDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");

  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");

  const [editForm, setEditForm] = useState({
    name: "",
    contact: "",
    email: "",
    phone: "",
    address: "",
    status: "Active",
  });

  const fetchClientDetails = async () => {
    if (!clientId) return;
    setLoading(true);
    setFetchError("");
    try {
      const data = await api.clients.get(clientId);
      setClient(data);
      setEditForm({
        name: data.name,
        contact: data.contact || data.name,
        email: data.email || "",
        phone: data.phone || "",
        address: data.address || "",
        status: data.status || "Active",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Client "${clientId}" not found.`;
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClientDetails();
  }, [clientId]);

  const handleUpdateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) return;
    setSubmitting(true);
    try {
      const updated = await api.clients.update(clientId, {
        name: editForm.name.trim(),
        contact: editForm.contact.trim(),
        email: editForm.email.trim() || undefined,
        phone: editForm.phone.trim() || undefined,
        address: editForm.address.trim() || undefined,
        status: editForm.status,
      });
      setClient((curr) => (curr ? { ...curr, ...updated } : null));
      setIsEditing(false);
      setFeedback("Client profile updated successfully.");
      window.setTimeout(() => setFeedback(""), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update client.";
      setFeedback(`Error: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClient = async () => {
    if (!clientId) return;
    setSubmitting(true);
    try {
      await api.clients.delete(clientId);
      navigate("/clients");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete client.";
      setFeedback(`Error: ${msg}`);
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-16 text-sm text-slate-500">
        <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
        Loading client profile from database...
      </div>
    );
  }

  if (fetchError || !client) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8">
        <EmptyState>
          {fetchError || "Client not found."}{" "}
          <Link className="font-medium text-blue-700" to="/clients">
            Return to clients
          </Link>
        </EmptyState>
      </div>
    );
  }

  const clientCases = client.cases || [];
  const clientMessages = communications.filter((item) => item.clientId === client.id);
  const clientDocuments = documents.filter((document) =>
    clientCases.some((item) => item.case_number === document.caseId)
  );
  const updates = activity.filter((item) =>
    clientCases.some((legalCase) => legalCase.case_number === item.caseId)
  );

  return (
    <div className="space-y-6">
      <Link
        to="/clients"
        className="flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700"
      >
        <ArrowLeft className="size-4" /> Back to clients
      </Link>

      <PageHeader
        title={client.name}
        description={`${client.id} · Client profile`}
        action={
          <div className="flex items-center gap-2">
            <StatusBadge status={client.status} />
            <Button variant="secondary" onClick={() => setIsEditing(true)}>
              <Pencil className="size-4" /> Edit profile
            </Button>
            <Button
              variant="secondary"
              onClick={() => setIsDeleting(true)}
              className="border-rose-200 text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          </div>
        }
      />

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

      <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <section className="h-fit rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex size-12 items-center justify-center rounded-full bg-blue-50 text-lg font-semibold text-blue-700">
            {client.name
              .split(" ")
              .map((part) => part[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </div>
          <h2 className="mt-4 font-semibold text-slate-900">{client.contact || client.name}</h2>
          <p className="mt-1 text-xs text-slate-500">Primary contact</p>

          <div className="mt-5 space-y-3 border-t border-slate-100 pt-5 text-sm text-slate-600">
            <p className="flex items-center gap-2">
              <Mail className="size-4 text-slate-400" />
              {client.email || "No email on file"}
            </p>
            <p className="flex items-center gap-2">
              <Phone className="size-4 text-slate-400" />
              {client.phone || "No phone on file"}
            </p>
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
              <span>{client.address || "No address on file"}</span>
            </p>
          </div>
        </section>

        <div className="space-y-5">
          <Panel title={`Related matters (${clientCases.length})`} icon={BriefcaseBusiness}>
            {clientCases.map((item) => (
              <Link
                key={item.id}
                to={`/cases/${item.case_number}`}
                className="flex items-center justify-between border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{item.title}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {item.case_number} · {item.case_type} · {item.priority} Priority
                  </p>
                </div>
                <StatusBadge status={item.status} />
              </Link>
            ))}
            {!clientCases.length && (
              <p className="p-5 text-sm text-slate-400">No active cases associated with this client.</p>
            )}
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Communication history" icon={MessageSquareText}>
              {clientMessages.map((item) => (
                <Item key={item.id} title={item.summary} meta={`${item.channel} · ${item.date}`} />
              ))}
              {!clientMessages.length && <EmptyState>No communications yet.</EmptyState>}
            </Panel>
            <Panel title="Documents" icon={FileText}>
              {clientDocuments.map((item) => (
                <Item key={item.id} title={item.name} meta={`${item.type} · ${item.modified}`} />
              ))}
              {!clientDocuments.length && <EmptyState>No documents yet.</EmptyState>}
            </Panel>
          </div>

          <Panel title="Recent case updates" icon={BriefcaseBusiness}>
            {updates.map((item) => (
              <Item key={item.id} title={item.title} meta={`${item.detail} · ${item.date}`} />
            ))}
            {!updates.length && <EmptyState>No recent updates.</EmptyState>}
          </Panel>
        </div>
      </div>

      {/* Edit Client Modal (Connected to PUT /api/clients/{id}) */}
      <Modal
        open={isEditing}
        onClose={() => setIsEditing(false)}
        title={`Edit Client ${client.id}`}
        description="Updates will be saved directly into the database."
      >
        <form onSubmit={handleUpdateClient}>
          <div className="space-y-4 p-5">
            <label className="block text-xs font-medium text-slate-600">
              Client / Company name *
              <input
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Primary contact person
              <input
                value={editForm.contact}
                onChange={(e) => setEditForm({ ...editForm, contact: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Email address
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Phone number
              <input
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Address
              <input
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Status
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className={inputClass}
              >
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
            <Button type="button" variant="secondary" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Client Confirmation Modal (Connected to DELETE /api/clients/{id}) */}
      <Modal
        open={isDeleting}
        onClose={() => setIsDeleting(false)}
        title="Delete Client"
        description={`Are you sure you want to delete ${client.name}?`}
      >
        <div className="p-5">
          <p className="text-sm text-slate-600">
            This will permanently remove client <strong>{client.name}</strong> ({client.id}) and all
            associated matters from the database.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsDeleting(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleDeleteClient}
              disabled={submitting}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              {submitting ? "Deleting..." : "Permanently Delete Client"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof FileText;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4">
        <Icon className="size-4 text-blue-700" />
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Item({ title, meta }: { title: string; meta: string }) {
  return (
    <div className="border-b border-slate-100 p-4 last:border-0">
      <p className="text-sm font-medium text-slate-800">{title}</p>
      <p className="mt-1 text-xs leading-5 text-slate-500">{meta}</p>
    </div>
  );
}
