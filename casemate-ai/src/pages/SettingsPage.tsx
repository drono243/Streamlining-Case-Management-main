import { useState } from "react";
import {
  Building2,
  Check,
  ChevronRight,
  MessageCircle,
  Plug,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, DemoBadge, PageHeader } from "../components/ui";

export function SettingsPage() {
  const navigate = useNavigate();
  const [section, setSection] = useState("Profile");
  const [saved, setSaved] = useState(false);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [changingPassword, setChangingPassword] = useState(false);
  const sections = [
    { name: "Profile", icon: UserRound },
    { name: "Firm", icon: Building2 },
    { name: "Security", icon: ShieldCheck },
    { name: "Integrations", icon: Plug },
  ];

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Manage your profile and workspace preferences." />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="h-fit rounded-xl border border-slate-200 bg-white p-2">
          {sections.map(({ name, icon: Icon }) => (
            <button
              key={name}
              onClick={() => setSection(name)}
              className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium ${section === name ? "bg-blue-50 text-blue-800" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <Icon className="size-4" />
              {name}
            </button>
          ))}
        </nav>
        <form onSubmit={save} className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-5">
            <h2 className="font-semibold text-slate-900">{section} settings</h2>
            <p className="mt-1 text-xs text-slate-500">
              Update the information shown across CaseMate AI.
            </p>
          </div>
          <div className="grid gap-5 p-6 sm:grid-cols-2">
            {section === "Profile" && (
              <>
                <label className="text-xs font-medium text-slate-600">
                  First name
                  <input
                    defaultValue="Alex"
                    className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Last name
                  <input
                    defaultValue="Morgan"
                    className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600 sm:col-span-2">
                  Email
                  <input
                    type="email"
                    defaultValue="alex.morgan@casemate.demo"
                    className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-slate-200 p-4 sm:col-span-2">
                  <span>
                    <span className="block text-sm font-medium text-slate-800">
                      Email notifications
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      Receive deadline and case activity alerts.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={emailAlerts}
                    onChange={(e) => setEmailAlerts(e.target.checked)}
                    className="size-4 accent-blue-700"
                  />
                </label>
              </>
            )}
            {section === "Firm" && (
              <>
                <label className="text-xs font-medium text-slate-600 sm:col-span-2">
                  Firm name
                  <input
                    defaultValue="Morgan & Associates LLP"
                    className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-500"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Time zone
                  <select
                    defaultValue="Eastern Time"
                    className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none"
                  >
                    <option>Eastern Time</option>
                    <option>Central Time</option>
                    <option>Pacific Time</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Date format
                  <select className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none">
                    <option>MM/DD/YYYY</option>
                    <option>DD/MM/YYYY</option>
                  </select>
                </label>
              </>
            )}
            {section === "Security" && (
              <div className="sm:col-span-2">
                <p className="text-sm font-medium text-slate-800">Password</p>
                <p className="mt-1 text-xs text-slate-500">Last changed 42 days ago.</p>
                {changingPassword ? (
                  <div className="mt-4 grid max-w-lg gap-4">
                    <label className="text-xs font-medium text-slate-600">
                      Current password
                      <input
                        required
                        type="password"
                        className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 outline-none focus:border-blue-500"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      New password
                      <input
                        required
                        type="password"
                        minLength={8}
                        className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3 outline-none focus:border-blue-500"
                      />
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-fit"
                      onClick={() => setChangingPassword(false)}
                    >
                      Cancel password change
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="mt-4"
                    onClick={() => setChangingPassword(true)}
                  >
                    Change password
                  </Button>
                )}
              </div>
            )}
            {section === "Integrations" && (
              <div className="sm:col-span-2">
                <div className="rounded-lg border border-slate-200">
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      <MessageCircle className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">WhatsApp Business</p>
                        <DemoBadge />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Not Connected · Configure reminders, webhooks, and message templates.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => navigate("/settings/integrations/whatsapp")}
                    >
                      Configure <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
            {saved && (
              <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="size-3" /> Saved
              </span>
            )}
            {section !== "Integrations" && <Button type="submit">Save changes</Button>}
          </div>
        </form>
      </div>
    </div>
  );
}
