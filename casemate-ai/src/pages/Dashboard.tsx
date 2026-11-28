import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Clock3,
  Loader2,
  PieChart,
  Plus,
  RefreshCw,
  Scale,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Button, DemoBadge, PageHeader, StatusBadge } from "../components/ui";
import { api, type CaseRecord, type ClientRecord } from "../services/api";
import { reminders, tasks } from "../data/demoData";

function safeFormatDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const parsed = new Date(`${dateStr}T12:00:00`);
    if (isNaN(parsed.getTime())) return dateStr;
    return parsed.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function Dashboard({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchDashboardData = async () => {
    setLoading(true);
    setError("");
    try {
      const [casesData, clientsData] = await Promise.all([
        api.cases.list(),
        api.clients.list(),
      ]);
      setCases(casesData);
      setClients(clientsData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load dashboard data from server.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Real data calculations
  const activeCases = useMemo(() => cases.filter((c) => c.status === "Active"), [cases]);
  const closedCases = useMemo(() => cases.filter((c) => c.status === "Closed"), [cases]);
  const pendingCases = useMemo(() => cases.filter((c) => c.status === "Pending"), [cases]);
  const highPriorityCases = useMemo(
    () => cases.filter((c) => c.priority === "High" && c.status !== "Closed"),
    [cases]
  );

  // Upcoming hearings (strictly future or today) sorted by nearest first
  const upcomingHearings = useMemo(() => {
    return cases
      .filter((c) => {
        const hearing = c.next_hearing_date || c.nextHearing;
        return hearing && hearing >= todayStr && c.status !== "Closed";
      })
      .sort((a, b) => {
        const dateA = a.next_hearing_date || a.nextHearing || "";
        const dateB = b.next_hearing_date || b.nextHearing || "";
        return dateA.localeCompare(dateB);
      });
  }, [cases, todayStr]);

  // Overdue hearings (past dates that were not closed)
  const overdueHearings = useMemo(() => {
    return cases.filter((c) => {
      const hearing = c.next_hearing_date || c.nextHearing;
      return hearing && hearing < todayStr && c.status !== "Closed";
    });
  }, [cases, todayStr]);

  // Case status distribution percentages for dynamic chart
  const totalCount = cases.length || 1;
  const activePercent = Math.round((activeCases.length / totalCount) * 100);
  const pendingPercent = Math.round((pendingCases.length / totalCount) * 100);
  const closedPercent = Math.round((closedCases.length / totalCount) * 100);

  // Case types breakdown
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    cases.forEach((c) => {
      const t = c.case_type || c.type || "Other";
      counts[t] = (counts[t] || 0) + 1;
    });
    return counts;
  }, [cases]);

  // Summary statistics cards
  const stats = [
    {
      label: "Active cases",
      value: activeCases.length,
      note: `${highPriorityCases.length} high priority`,
      icon: BriefcaseBusiness,
      onClick: () => onNavigate("cases"),
    },
    {
      label: "Total clients",
      value: clients.length,
      note: `${clients.filter((c) => c.status === "Active").length} active accounts`,
      icon: Users,
      onClick: () => onNavigate("clients"),
    },
    {
      label: "Upcoming hearings",
      value: upcomingHearings.length,
      note:
        upcomingHearings.length > 0
          ? `Next ${safeFormatDate(upcomingHearings[0].next_hearing_date || upcomingHearings[0].nextHearing)}`
          : overdueHearings.length > 0
            ? `${overdueHearings.length} past hearing dates`
            : "No hearings scheduled",
      icon: Scale,
      onClick: () => onNavigate("calendar"),
    },
    {
      label: "Closed matters",
      value: closedCases.length,
      note: `${closedPercent}% completion rate`,
      icon: CheckCircle2,
      onClick: () => onNavigate("cases"),
    },
    {
      label: "High-priority cases",
      value: highPriorityCases.length,
      note: "Require attention",
      icon: TriangleAlert,
      onClick: () => onNavigate("cases"),
    },
  ];

  // Demo tasks fallback (tasks API not yet integrated into database)
  const openTasks = tasks.filter((task) => !task.done);

  return (
    <div className="space-y-7">
      <PageHeader
        title="Good morning, Alex"
        description="Here’s what needs your attention across the firm today."
        action={
          <Button onClick={() => onNavigate("cases")}>
            <Plus className="size-4" /> New case
          </Button>
        }
      />

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" onClick={fetchDashboardData} className="h-8 px-2.5 text-xs">
            <RefreshCw className="mr-1 size-3" /> Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-16 text-sm text-slate-500">
          <Loader2 className="mr-2 size-5 animate-spin text-blue-700" />
          Loading practice statistics from backend...
        </div>
      ) : (
        <>
          {/* Top 5 Metric Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {stats.map(({ label, value, note, icon: Icon, onClick }) => (
              <button
                key={label}
                onClick={onClick}
                className="group rounded-xl border border-slate-200 bg-white p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between">
                  <p className="text-xs font-medium text-slate-500">{label}</p>
                  <Icon className="size-4 text-blue-700 group-hover:scale-110 transition-transform" />
                </div>
                <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{value}</p>
                <p className="mt-1 text-[11px] text-slate-500">{note}</p>
              </button>
            ))}
          </div>

          {/* Three-Column Operational Grid */}
          <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr_1fr]">
            {/* Panel 1: Upcoming Hearings (Real Data) */}
            <Panel
              title="Upcoming hearings"
              subtitle="Court appearances across active matters"
              action={() => onNavigate("calendar")}
            >
              {upcomingHearings.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No upcoming court hearings scheduled.
                </div>
              ) : (
                upcomingHearings.slice(0, 4).map((item) => {
                  const caseNum = item.case_number || String(item.id);
                  const hearingDate = item.next_hearing_date || item.nextHearing || "";
                  const court = item.court || item.court_name || "Superior Court";
                  const clientName = item.client || item.client_name || "Client";

                  return (
                    <button
                      key={item.id}
                      onClick={() => onNavigate(`cases/${caseNum}`)}
                      className="flex w-full gap-4 border-b border-slate-100 px-5 py-4 text-left last:border-0 hover:bg-slate-50 transition-colors"
                    >
                      <DateBlock date={hearingDate} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {court} · {clientName}
                        </p>
                        <p className="mt-1 text-[11px] font-medium text-blue-700">{caseNum}</p>
                      </div>
                    </button>
                  );
                })
              )}
            </Panel>

            {/* Panel 2: Case Status & Practice Area Distribution Chart (Real Data) */}
            <Panel
              title="Matter distribution"
              subtitle={`${cases.length} cases dynamically analyzed`}
              action={() => onNavigate("cases")}
            >
              <div className="space-y-4 p-5">
                {/* Dynamic Status Progress Bars */}
                <div>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <span className="size-2 rounded-full bg-emerald-500" /> Active
                    </span>
                    <span className="text-slate-600">
                      {activeCases.length} ({activePercent}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                      style={{ width: `${activePercent}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <span className="size-2 rounded-full bg-amber-500" /> Pending
                    </span>
                    <span className="text-slate-600">
                      {pendingCases.length} ({pendingPercent}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-amber-500 rounded-full transition-all duration-500"
                      style={{ width: `${pendingPercent}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="flex items-center gap-1.5 text-slate-700">
                      <span className="size-2 rounded-full bg-slate-400" /> Closed
                    </span>
                    <span className="text-slate-600">
                      {closedCases.length} ({closedPercent}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-slate-400 rounded-full transition-all duration-500"
                      style={{ width: `${closedPercent}%` }}
                    />
                  </div>
                </div>

                {/* Practice Areas Breakdown */}
                <div className="border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Top Practice Areas
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {Object.entries(typeCounts).map(([type, count]) => (
                      <span
                        key={type}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700"
                      >
                        {type}: <strong className="font-semibold">{count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>

            {/* Panel 3: Pending Tasks & Reminders (Clearly Labelled Demo / Workflow State) */}
            <Panel
              title="Pending tasks"
              subtitle="Priority work due soon"
              action={() => onNavigate("tasks")}
            >
              <div className="divide-y divide-slate-100">
                {openTasks.slice(0, 3).map((task) => (
                  <div key={task.id} className="px-5 py-3.5">
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-1 size-2 rounded-full shrink-0 ${
                          task.overdue
                            ? "bg-rose-500"
                            : task.priority === "High"
                              ? "bg-amber-500"
                              : "bg-blue-500"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium leading-5 text-slate-900">
                          {task.title}
                        </p>
                        <p
                          className={`mt-0.5 text-xs ${
                            task.overdue ? "font-medium text-rose-600" : "text-slate-500"
                          }`}
                        >
                          {task.overdue ? "Overdue · " : ""}
                          {task.due}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-5 py-2.5 text-[11px] text-slate-500">
                <span>Task tracking module</span>
                <DemoBadge />
              </div>
            </Panel>
          </div>

          {/* Two-Column Detail Grid */}
          <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
            {/* Panel 4: Recent Matter Activity (Real Data from Live Cases) */}
            <Panel
              title="Recent matter activity"
              subtitle="Latest filings and docket additions"
              action={() => onNavigate("cases")}
            >
              {cases.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No case activity recorded.
                </div>
              ) : (
                cases.slice(0, 5).map((item) => {
                  const caseNum = item.case_number || String(item.id);
                  const clientName = item.client || item.client_name || "Client";
                  const filing = item.filingDate || item.filing_date;

                  return (
                    <button
                      key={item.id}
                      onClick={() => onNavigate(`cases/${caseNum}`)}
                      className="flex w-full items-center gap-4 border-b border-slate-100 px-5 py-4 text-left last:border-0 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                        <BriefcaseBusiness className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {caseNum} · {clientName} · {item.type || item.case_type}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-slate-400">
                        {filing ? safeFormatDate(filing) : "Active"}
                      </span>
                    </button>
                  );
                })
              )}
            </Panel>

            {/* Panel 5: High-Priority Matters (Real Data) */}
            <Panel
              title="High-priority matters"
              subtitle="Cases requiring closer attention"
              action={() => onNavigate("cases")}
            >
              {highPriorityCases.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No high-priority matters requiring urgent review.
                </div>
              ) : (
                highPriorityCases.map((item) => {
                  const caseNum = item.case_number || String(item.id);
                  const lawyer = item.attorney || item.assigned_lawyer || "Alex Morgan";

                  return (
                    <button
                      key={item.id}
                      onClick={() => onNavigate(`cases/${caseNum}`)}
                      className="flex w-full items-center gap-3 border-b border-slate-100 px-5 py-4 text-left last:border-0 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {caseNum} · {lawyer}
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </button>
                  );
                })
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle: string;
  action: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        <Button variant="ghost" onClick={action}>
          View <ArrowRight className="size-4" />
        </Button>
      </div>
      {children}
    </section>
  );
}

function DateBlock({ date }: { date: string }) {
  let month = "—";
  let day = "—";
  try {
    const parsed = new Date(`${date}T12:00:00`);
    if (!isNaN(parsed.getTime())) {
      month = parsed.toLocaleDateString("en-US", { month: "short" });
      day = String(parsed.getDate());
    }
  } catch {
    // fallback
  }

  return (
    <div className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
      <span className="text-[10px] font-semibold uppercase text-blue-700">{month}</span>
      <span className="text-base font-semibold text-slate-900">{day}</span>
    </div>
  );
}
