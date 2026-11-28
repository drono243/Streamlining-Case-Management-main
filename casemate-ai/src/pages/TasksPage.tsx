import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Circle, Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, EmptyState, Modal, PageHeader, SearchInput, inputClass } from "../components/ui";
import { api, type TaskRecord, type CaseRecord } from "../services/api";

type Priority = "High" | "Medium" | "Low";

interface TaskFormData {
  title: string;
  description: string;
  caseId: string;
  assignee: string;
  priority: Priority;
  status: string;
  dueDate: string;
}

const emptyTaskForm: TaskFormData = {
  title: "",
  description: "",
  caseId: "",
  assignee: "Alex Morgan",
  priority: "Medium",
  status: "Pending",
  dueDate: "",
};

export function TasksPage() {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Open");
  const [priorityFilter, setPriorityFilter] = useState("All");

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const [form, setForm] = useState<TaskFormData>(emptyTaskForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Delete confirmation modal state
  const [deletingTask, setDeletingTask] = useState<TaskRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Load live tasks and cases from backend
  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [fetchedTasks, fetchedCases] = await Promise.all([
        api.tasks.list(),
        api.cases.list(),
      ]);
      setTasks(fetchedTasks);
      setCases(fetchedCases);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load tasks from backend.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showSuccessBanner = (msg: string) => {
    setSuccess(msg);
    window.setTimeout(() => setSuccess(""), 4000);
  };

  // Filter tasks based on search, status filter, and priority filter
  const filtered = useMemo(() => {
    const query = search.toLowerCase().trim();
    return tasks.filter((task) => {
      const matchesQuery =
        !query ||
        [
          task.title,
          task.description || "",
          task.case || task.case_title || "",
          task.caseId || task.case_number || "",
          task.assignee || task.assigned_to || "",
        ].some((value) => value.toLowerCase().includes(query));

      const matchesStatus =
        statusFilter === "All" ||
        (statusFilter === "Completed" ? task.done : !task.done);

      const matchesPriority =
        priorityFilter === "All" || task.priority === priorityFilter;

      return matchesQuery && matchesStatus && matchesPriority;
    });
  }, [tasks, search, statusFilter, priorityFilter]);

  // Toggle complete / incomplete status
  const toggleTask = async (task: TaskRecord) => {
    const newStatus = task.done ? "Pending" : "Completed";
    try {
      const updated = await api.tasks.update(task.id, { status: newStatus });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      showSuccessBanner(
        newStatus === "Completed"
          ? `Marked "${task.title}" as completed.`
          : `Reopened "${task.title}".`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to toggle task.";
      setError(msg);
    }
  };

  // Open Create Task modal
  const openCreate = () => {
    setEditing(null);
    setForm(emptyTaskForm);
    setFormError("");
    setFormOpen(true);
  };

  // Open Edit Task modal
  const openEdit = (task: TaskRecord) => {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description || "",
      caseId: task.case_number || (task.case_id ? String(task.case_id) : ""),
      assignee: task.assigned_to || task.assignee || "Alex Morgan",
      priority: (task.priority as Priority) || "Medium",
      status: task.status || (task.done ? "Completed" : "Pending"),
      dueDate: task.due_date || task.dueDate || "",
    });
    setFormError("");
    setFormOpen(true);
  };

  // Save (Create or Update) task to SQLite backend
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Task title is required.");
      return;
    }

    setSubmitting(true);
    setFormError("");

    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      case_id: form.caseId || undefined,
      assigned_to: form.assignee,
      priority: form.priority,
      status: form.status,
      due_date: form.dueDate || undefined,
    };

    try {
      if (editing) {
        const updated = await api.tasks.update(editing.id, payload);
        setTasks((prev) => prev.map((t) => (t.id === editing.id ? updated : t)));
        showSuccessBanner(`Task "${updated.title}" updated successfully.`);
      } else {
        const created = await api.tasks.create(payload);
        setTasks((prev) => [created, ...prev]);
        showSuccessBanner(`Task "${created.title}" created successfully.`);
      }
      setFormOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save task to backend.";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Confirm delete task
  const handleDeleteConfirm = async () => {
    if (!deletingTask) return;
    setDeleting(true);
    try {
      await api.tasks.delete(deletingTask.id);
      setTasks((prev) => prev.filter((t) => t.id !== deletingTask.id));
      showSuccessBanner(`Task "${deletingTask.title}" deleted.`);
      setDeletingTask(null);
      if (formOpen && editing?.id === deletingTask.id) {
        setFormOpen(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete task.";
      setError(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks"
        description="Assign, prioritize, and track work across active matters."
        action={
          <Button onClick={openCreate}>
            <Plus className="size-4" /> Create task
          </Button>
        }
      />

      {success && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          <Check className="size-4" />
          {success}
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" onClick={loadData} className="h-8 px-2.5 text-xs">
            <RefreshCw className="mr-1 size-3" /> Retry
          </Button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search tasks, cases, lawyers..."
            className="w-full lg:max-w-sm"
          />
          <div className="flex flex-wrap gap-2 lg:ml-auto">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none"
            >
              <option value="All">All Priorities</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
            <div className="flex rounded-lg bg-slate-100 p-1">
              {["Open", "Completed", "All"].map((item) => (
                <button
                  key={item}
                  onClick={() => setStatusFilter(item)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    statusFilter === item
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-20 text-sm text-slate-500">
            <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
            Loading tasks from backend database...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="w-14" />
                  <th className="px-3 py-3">Task</th>
                  <th className="px-4 py-3">Related case</th>
                  <th className="px-4 py-3">Assigned lawyer</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Due date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="w-20 px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50 transition-colors">
                    <td className="pl-5">
                      <button
                        onClick={() => toggleTask(task)}
                        aria-label={task.done ? "Mark incomplete" : "Mark complete"}
                        className={`flex size-5 items-center justify-center rounded-full transition-colors ${
                          task.done
                            ? "bg-blue-700 text-white"
                            : "text-slate-300 hover:text-blue-700"
                        }`}
                      >
                        {task.done ? <Check className="size-3" /> : <Circle className="size-5" />}
                      </button>
                    </td>
                    <td className="px-3 py-4">
                      <p
                        className={`text-sm font-medium ${
                          task.done ? "text-slate-400 line-through" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </p>
                      {task.description && (
                        <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                          {task.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-600">
                      {task.case || task.case_title ? (
                        <span>
                          <strong className="text-blue-700 font-medium mr-1">
                            {task.case_number || task.caseId}:
                          </strong>
                          {task.case || task.case_title}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">No linked matter</span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-600">
                      {task.assignee || task.assigned_to || "Alex Morgan"}
                    </td>
                    <td className="px-4 py-4">
                      <PriorityBadge priority={(task.priority as Priority) || "Medium"} />
                    </td>
                    <td
                      className={`px-4 py-4 text-sm ${
                        task.overdue && !task.done
                          ? "font-semibold text-rose-600"
                          : "text-slate-500"
                      }`}
                    >
                      {task.overdue && !task.done ? "Overdue · " : ""}
                      {task.due || task.due_date || "—"}
                    </td>
                    <td className="px-4 py-4 text-xs font-medium text-slate-600">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          task.status === "Completed"
                            ? "bg-emerald-50 text-emerald-700"
                            : task.status === "In Progress"
                            ? "bg-blue-50 text-blue-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {task.status}
                      </span>
                    </td>
                    <td className="px-3 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEdit(task)}
                          aria-label="Edit task"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-700 transition-colors"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          onClick={() => setDeletingTask(task)}
                          aria-label="Delete task"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && (
              <EmptyState>No tasks match these filters.</EmptyState>
            )}
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit task" : "Create task"}
        description={
          editing
            ? "Update task details in the SQLite backend database."
            : "Assign and track a new task linked directly to your database."
        }
      >
        <form onSubmit={handleSave} className="grid gap-4 p-5 sm:grid-cols-2">
          <label className="text-xs font-medium text-slate-600 sm:col-span-2">
            Task title *
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputClass}
              placeholder="e.g. Draft Motion for Summary Judgment"
            />
          </label>

          <label className="text-xs font-medium text-slate-600 sm:col-span-2">
            Description / Notes
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputClass}
              placeholder="Optional notes or instructions for this task..."
            />
          </label>

          <label className="text-xs font-medium text-slate-600">
            Related case
            <select
              value={form.caseId}
              onChange={(e) => setForm({ ...form, caseId: e.target.value })}
              className={inputClass}
            >
              <option value="">No linked case</option>
              {cases
                .filter((item) => item.status !== "Closed")
                .map((item) => (
                  <option key={item.id} value={item.case_number}>
                    {item.case_number} — {item.title}
                  </option>
                ))}
            </select>
          </label>

          <label className="text-xs font-medium text-slate-600">
            Assigned lawyer
            <select
              value={form.assignee}
              onChange={(e) => setForm({ ...form, assignee: e.target.value })}
              className={inputClass}
            >
              <option>Alex Morgan</option>
              <option>Priya Shah</option>
              <option>Jordan Lee</option>
            </select>
          </label>

          <label className="text-xs font-medium text-slate-600">
            Priority
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
              className={inputClass}
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </label>

          <label className="text-xs font-medium text-slate-600">
            Status
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className={inputClass}
            >
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </label>

          <label className="text-xs font-medium text-slate-600 sm:col-span-2">
            Due date
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className={inputClass}
            />
          </label>

          {formError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 sm:col-span-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex justify-between items-center sm:col-span-2 pt-2">
            {editing ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDeletingTask(editing)}
                disabled={submitting}
                className="border-rose-200 text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="mr-1 size-3.5" /> Delete
              </Button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setFormOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : editing ? "Save changes" : "Create task"}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deletingTask)}
        onClose={() => setDeletingTask(null)}
        title="Delete Task"
        description="Are you sure you want to permanently delete this task? This cannot be undone."
      >
        <div className="space-y-4 p-5">
          <p className="text-sm text-slate-700">
            Task: <strong>{deletingTask?.title}</strong>
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => setDeletingTask(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {deleting ? "Deleting..." : "Delete Permanently"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className={`rounded-full px-2 py-1 text-xs font-medium ${
        priority === "High"
          ? "bg-rose-50 text-rose-700"
          : priority === "Medium"
          ? "bg-amber-50 text-amber-700"
          : "bg-slate-100 text-slate-600"
      }`}
    >
      {priority}
    </span>
  );
}
