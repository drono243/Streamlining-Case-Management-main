import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
  User,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, EmptyState, Modal, PageHeader, StatusBadge, inputClass } from "../components/ui";
import { api, type CaseRecord } from "../services/api";

interface CalendarHearing {
  caseId: number;
  case_number: string;
  title: string;
  client: string;
  court: string;
  date: string; // YYYY-MM-DD
  time: string;
  status: string;
  priority: string;
  case_type: string;
}

function safeFormatDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const parts = dateStr.split("-").map(Number);
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      const dt = new Date(parts[0], parts[1] - 1, parts[2], 12);
      return dt.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

export function CalendarPage() {
  const navigate = useNavigate();
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(
    () =>
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
        today.getDate()
      ).padStart(2, "0")}`,
    [today]
  );

  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedHearing, setSelectedHearing] = useState<CalendarHearing | null>(null);

  // Modals
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState("");

  // Schedule Form State
  const [scheduleForm, setScheduleForm] = useState({
    case_number: "",
    hearing_date: todayStr,
    court_name: "",
  });

  // Reschedule Form State
  const [rescheduleDate, setRescheduleDate] = useState("");

  const fetchCases = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.cases.list();
      setCases(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load hearings from backend.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCases();
  }, []);

  // Filter out closed cases and cases without hearing dates
  const activeHearings = useMemo<CalendarHearing[]>(() => {
    return cases
      .filter((c) => {
        const hDate = c.next_hearing_date || c.nextHearing;
        return Boolean(hDate && hDate.trim() && c.status !== "Closed");
      })
      .map((c) => {
        const hDate = (c.next_hearing_date || c.nextHearing)!.trim();
        return {
          caseId: c.id,
          case_number: c.case_number || String(c.id),
          title: c.title,
          client: c.client || c.client_name || "Client",
          court: c.court || c.court_name || "Court appearance",
          date: hDate,
          time: "09:30 AM",
          status: c.status,
          priority: c.priority,
          case_type: c.case_type || c.type || "Litigation",
        };
      });
  }, [cases]);

  // Construct 42-day calendar grid
  const days = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    return Array.from({ length: 42 }, (_, index) => {
      const offset = index - firstDayIndex + 1;
      let cellDate: Date;
      let inMonth = true;

      if (offset < 1) {
        cellDate = new Date(year, month - 1, daysInPrevMonth + offset, 12);
        inMonth = false;
      } else if (offset > daysInMonth) {
        cellDate = new Date(year, month + 1, offset - daysInMonth, 12);
        inMonth = false;
      } else {
        cellDate = new Date(year, month, offset, 12);
        inMonth = true;
      }

      const dateString = `${cellDate.getFullYear()}-${String(cellDate.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(cellDate.getDate()).padStart(2, "0")}`;

      const cellHearings = activeHearings.filter((h) => h.date === dateString);

      return {
        date: cellDate,
        dateString,
        inMonth,
        isToday: dateString === todayStr,
        isSelected: dateString === selectedDate,
        hearings: cellHearings,
      };
    });
  }, [viewDate, activeHearings, todayStr, selectedDate]);

  // Hearings for currently selected date
  const selectedDateHearings = useMemo(() => {
    return activeHearings.filter((h) => h.date === selectedDate);
  }, [activeHearings, selectedDate]);

  // Active cases available for scheduling
  const schedulableCases = useMemo(() => {
    return cases.filter((c) => c.status !== "Closed");
  }, [cases]);

  const handleOpenSchedule = () => {
    const defaultCase = schedulableCases[0];
    setScheduleForm({
      case_number: defaultCase ? defaultCase.case_number : "",
      hearing_date: selectedDate || todayStr,
      court_name: defaultCase?.court_name || defaultCase?.court || "",
    });
    setModalError("");
    setScheduleModalOpen(true);
  };

  const handleCaseSelectChange = (caseNum: string) => {
    const target = cases.find((c) => c.case_number === caseNum);
    setScheduleForm((curr) => ({
      ...curr,
      case_number: caseNum,
      court_name: target?.court_name || target?.court || curr.court_name,
    }));
  };

  // Schedule or Reschedule a case's next_hearing_date
  const handleSaveHearing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleForm.case_number || !scheduleForm.hearing_date) {
      setModalError("Please select a case and hearing date.");
      return;
    }

    setSubmitting(true);
    setModalError("");
    try {
      await api.cases.update(scheduleForm.case_number, {
        next_hearing_date: scheduleForm.hearing_date,
        court_name: scheduleForm.court_name || undefined,
      });

      setScheduleModalOpen(false);
      setSuccess(`Hearing scheduled for case ${scheduleForm.case_number} on ${safeFormatDate(scheduleForm.hearing_date)}.`);
      window.setTimeout(() => setSuccess(""), 4000);

      // Refresh real API data from database
      await fetchCases();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update hearing date.";
      setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Reschedule from hearing detail modal
  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHearing || !rescheduleDate) return;

    setSubmitting(true);
    setModalError("");
    try {
      await api.cases.update(selectedHearing.case_number, {
        next_hearing_date: rescheduleDate,
      });

      setRescheduleModalOpen(false);
      setSelectedHearing(null);
      setSuccess(`Rescheduled hearing for ${selectedHearing.case_number} to ${safeFormatDate(rescheduleDate)}.`);
      window.setTimeout(() => setSuccess(""), 4000);

      await fetchCases();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reschedule hearing.";
      setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Clear hearing from case
  const handleRemoveHearing = async (hearing: CalendarHearing) => {
    setSubmitting(true);
    try {
      await api.cases.update(hearing.case_number, {
        next_hearing_date: null,
      });
      setSelectedHearing(null);
      setSuccess(`Hearing date removed for case ${hearing.case_number}.`);
      window.setTimeout(() => setSuccess(""), 4000);
      await fetchCases();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to remove hearing.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar"
        description="Court appearances, hearings, and docket deadlines across active matters."
        action={
          <Button onClick={handleOpenSchedule}>
            <CalendarPlus className="size-4" /> Schedule hearing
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
          <Button variant="secondary" onClick={fetchCases} className="h-8 px-2.5 text-xs">
            <RefreshCw className="mr-1 size-3" /> Retry
          </Button>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {/* Navigation Bar */}
        <div className="relative flex flex-col gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))
              }
              aria-label="Previous month"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              onClick={() =>
                setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))
              }
              aria-label="Next month"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              onClick={() => {
                setViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
                setSelectedDate(todayStr);
              }}
              className="ml-1 h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              Today
            </button>
          </div>

          <h2 className="text-lg font-semibold text-slate-900 sm:absolute sm:left-1/2 sm:-translate-x-1/2">
            {viewDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </h2>

          <div className="flex items-center gap-2 sm:ml-auto">
            <span className="text-xs text-slate-500">
              <strong>{activeHearings.length}</strong> active hearings scheduled
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center p-20 text-sm text-slate-500">
            <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
            Loading hearing schedule from backend...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              {/* Day of Week Header */}
              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                  <div
                    key={day}
                    className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* 42-Day Grid */}
              <div className="grid grid-cols-7">
                {days.map((day, index) => {
                  const hasHearings = day.hearings.length > 0;
                  return (
                    <div
                      key={day.dateString}
                      onClick={() => setSelectedDate(day.dateString)}
                      className={`min-h-28 border-b border-r border-slate-100 p-2 transition-colors cursor-pointer ${
                        !day.inMonth ? "bg-slate-50/70" : "bg-white"
                      } ${day.isSelected ? "ring-2 ring-inset ring-blue-600/30 bg-blue-50/20" : "hover:bg-slate-50/80"} ${
                        index % 7 === 6 ? "border-r-0" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`flex size-6 items-center justify-center rounded-full text-xs transition-colors ${
                            day.isToday
                              ? "bg-blue-700 font-semibold text-white shadow-sm"
                              : day.inMonth
                              ? "text-slate-700 font-medium"
                              : "text-slate-300"
                          }`}
                        >
                          {day.date.getDate()}
                        </span>

                        {hasHearings && (
                          <span className="inline-flex items-center rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                            {day.hearings.length}
                          </span>
                        )}
                      </div>

                      {/* Hearing Pills */}
                      <div className="mt-1.5 space-y-1">
                        {day.hearings.map((hearing) => (
                          <button
                            key={hearing.caseId}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedHearing(hearing);
                            }}
                            className="w-full truncate rounded border border-blue-200 bg-blue-50/90 px-1.5 py-1 text-left text-[11px] font-medium text-blue-900 hover:bg-blue-100 hover:border-blue-300 transition-colors shadow-2xs"
                          >
                            <span className="font-semibold text-blue-700 mr-1">
                              {hearing.case_number}:
                            </span>
                            {hearing.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Legend / Status Footer */}
        <div className="flex flex-wrap items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-blue-600" /> Court Hearing
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-blue-700" /> Today
            </span>
          </div>
          <span>Click any date or hearing to inspect docket details</span>
        </div>
      </section>

      {/* Selected Date Detail Section */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Docket Schedule for {safeFormatDate(selectedDate)}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {selectedDateHearings.length} court appearance{selectedDateHearings.length === 1 ? "" : "s"} scheduled
            </p>
          </div>
          <Button onClick={handleOpenSchedule} className="h-8 px-3 text-xs">
            <Plus className="mr-1 size-3.5" /> Add hearing for this date
          </Button>
        </div>

        {selectedDateHearings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No hearings scheduled for {safeFormatDate(selectedDate)}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {selectedDateHearings.map((h) => (
              <div key={h.caseId} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-blue-700">{h.case_number}</span>
                    <StatusBadge status={h.status} />
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        h.priority === "High" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {h.priority} priority
                    </span>
                  </div>
                  <h4 className="text-base font-medium text-slate-900">{h.title}</h4>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <User className="size-3.5 text-slate-400" /> Client: {h.client}
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="size-3.5 text-slate-400" /> Court: {h.court}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    className="h-8 px-3 text-xs"
                    onClick={() => {
                      setSelectedHearing(h);
                      setRescheduleDate(h.date);
                      setRescheduleModalOpen(true);
                    }}
                  >
                    <Pencil className="mr-1 size-3" /> Reschedule
                  </Button>
                  <Button
                    className="h-8 px-3 text-xs"
                    onClick={() => navigate(`/cases/${h.case_number}`)}
                  >
                    Open Case <ExternalLink className="ml-1 size-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Hearing Inspection Modal */}
      <Modal
        open={Boolean(selectedHearing) && !rescheduleModalOpen}
        onClose={() => setSelectedHearing(null)}
        title={selectedHearing ? `Hearing: ${selectedHearing.case_number}` : "Hearing Details"}
      >
        {selectedHearing && (
          <div className="space-y-4 p-5">
            <div>
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedHearing.status} />
                <span className="text-xs font-medium text-blue-700">{selectedHearing.case_type}</span>
              </div>
              <h3 className="mt-2 text-lg font-semibold text-slate-900">{selectedHearing.title}</h3>
            </div>

            <div className="space-y-2.5 rounded-lg border border-slate-100 bg-slate-50 p-4 text-sm text-slate-700">
              <p className="flex items-center gap-2">
                <CalendarDays className="size-4 text-blue-700" />
                <span>
                  <strong>Date:</strong> {safeFormatDate(selectedHearing.date)} at {selectedHearing.time}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <MapPin className="size-4 text-blue-700" />
                <span>
                  <strong>Court:</strong> {selectedHearing.court}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <User className="size-4 text-blue-700" />
                <span>
                  <strong>Client:</strong> {selectedHearing.client}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <Button
                variant="secondary"
                onClick={() => handleRemoveHearing(selectedHearing)}
                disabled={submitting}
                className="border-rose-200 text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="mr-1 size-3.5" /> Remove Hearing
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setRescheduleDate(selectedHearing.date);
                  setRescheduleModalOpen(true);
                }}
              >
                <Pencil className="mr-1 size-3.5" /> Reschedule Date
              </Button>
              <Button onClick={() => navigate(`/cases/${selectedHearing.case_number}`)}>
                Open Case Dossier <ExternalLink className="ml-1 size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Schedule Hearing Modal (PUT /api/cases/{case_number}) */}
      <Modal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title="Schedule Court Hearing"
        description="Assigns or updates the hearing appearance date for an active case directly in the database."
      >
        <form onSubmit={handleSaveHearing} className="space-y-4 p-5">
          <label className="block text-xs font-medium text-slate-600">
            Active Matter *
            <select
              required
              value={scheduleForm.case_number}
              onChange={(e) => handleCaseSelectChange(e.target.value)}
              className={inputClass}
            >
              <option value="">Select a case docket</option>
              {schedulableCases.map((c) => (
                <option key={c.id} value={c.case_number}>
                  {c.case_number} — {c.title} ({c.client || c.client_name})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Hearing Date *
            <input
              required
              type="date"
              value={scheduleForm.hearing_date}
              onChange={(e) =>
                setScheduleForm((curr) => ({ ...curr, hearing_date: e.target.value }))
              }
              className={inputClass}
            />
          </label>

          <label className="block text-xs font-medium text-slate-600">
            Court / Tribunal Name
            <input
              value={scheduleForm.court_name}
              onChange={(e) =>
                setScheduleForm((curr) => ({ ...curr, court_name: e.target.value }))
              }
              className={inputClass}
              placeholder="e.g. San Francisco Superior Court"
            />
          </label>

          <p className="text-[11px] text-slate-500">
            * Note: This updates the case&apos;s court docket in the backend database. Generic non-case
            calendar entries are not persisted until generic event models are introduced.
          </p>

          {modalError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              <AlertCircle className="size-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setScheduleModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving to Database..." : "Save Hearing Date"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reschedule Hearing Modal */}
      <Modal
        open={rescheduleModalOpen}
        onClose={() => setRescheduleModalOpen(false)}
        title={`Reschedule Hearing: ${selectedHearing?.case_number}`}
        description="Choose a new court hearing date to update the database."
      >
        <form onSubmit={handleRescheduleSubmit} className="space-y-4 p-5">
          <label className="block text-xs font-medium text-slate-600">
            New Hearing Date *
            <input
              required
              type="date"
              value={rescheduleDate}
              onChange={(e) => setRescheduleDate(e.target.value)}
              className={inputClass}
            />
          </label>

          {modalError && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              <AlertCircle className="size-4 shrink-0" />
              <span>{modalError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRescheduleModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Updating Database..." : "Confirm New Date"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
