import { useState } from "react";
import {
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Scale,
  Settings,
  Shield,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { SearchInput } from "./ui";
import { useAuth } from "../context/AuthContext";

const navigation = [
  { path: "/", label: "Dashboard", icon: LayoutDashboard },
  { path: "/cases", label: "Cases", icon: BriefcaseBusiness },
  { path: "/clients", label: "Clients", icon: Users },
  { path: "/documents", label: "Documents", icon: FileText },
  { path: "/calendar", label: "Calendar", icon: CalendarDays },
  { path: "/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/ai-assistant", label: "AI Assistant", icon: MessageSquareText },
  { path: "/reminders", label: "Reminder Center", icon: Smartphone },
];

const utilityNavigation = [
  { path: "/notifications", label: "Notifications", icon: Bell },
  { path: "/settings", label: "Settings", icon: Settings },
];

const titleForPath = (path: string) => {
  if (path.startsWith("/cases/")) return "Case details";
  if (path.startsWith("/clients/")) return "Client details";
  if (path === "/settings/integrations/whatsapp") return "WhatsApp integration";
  return (
    [...navigation, ...utilityNavigation].find((item) => item.path === path)?.label ?? "CaseMate AI"
  );
};

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [userDropdown, setUserDropdown] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();

  const initials = user?.full_name
    ? user.full_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "U";

  const Sidebar = () => (
    <aside className="flex h-full w-[252px] flex-col border-r border-slate-200 bg-white">
      <button
        onClick={() => navigate("/")}
        className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5 text-left"
      >
        <div className="flex size-8 items-center justify-center rounded-lg bg-blue-700 text-white">
          <Scale className="size-[18px]" strokeWidth={2} />
        </div>
        <div>
          <div className="text-[15px] font-semibold tracking-tight text-slate-950">CaseMate AI</div>
          <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
            Legal workspace
          </div>
        </div>
      </button>
      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          Workspace
        </p>
        <div className="space-y-1">
          {navigation.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition ${
                  isActive
                    ? "bg-blue-50 text-blue-800"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="size-[18px]" strokeWidth={isActive ? 2.2 : 1.8} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
        <div className="pt-5">
          <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Account
          </p>
          <div className="space-y-1">
            {utilityNavigation.map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition ${
                    isActive
                      ? "bg-blue-50 text-blue-800"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="size-[18px]" />
                {label}
                {path === "/notifications" && (
                  <span className="ml-auto flex size-5 items-center justify-center rounded-full bg-blue-700 text-[10px] text-white">
                    3
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      </nav>

      <div className="relative m-3">
        <button
          onClick={() => setUserDropdown(!userDropdown)}
          className="flex w-full items-center gap-3 rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50 transition"
        >
          <div className="flex size-9 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-800">
              {user?.full_name || "User"}
            </p>
            <p className="truncate text-xs text-slate-500 flex items-center gap-1">
              <Shield className="size-3 text-blue-600" />
              {user?.role || "Member"}
            </p>
          </div>
          <ChevronDown className="size-4 text-slate-400" />
        </button>

        {userDropdown && (
          <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-50">
            <div className="px-3 py-2 border-b border-slate-100 text-xs">
              <p className="font-semibold text-slate-900">{user?.full_name}</p>
              <p className="text-slate-500 truncate">{user?.email}</p>
            </div>
            <button
              onClick={() => {
                setUserDropdown(false);
                navigate("/settings");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Settings className="size-3.5 text-slate-500" /> Profile & Settings
            </button>
            <button
              onClick={() => {
                setUserDropdown(false);
                logout();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <LogOut className="size-3.5" /> Sign Out
            </button>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="fixed inset-y-0 left-0 z-30 hidden lg:block">
        <Sidebar />
      </div>
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close menu"
            className="absolute inset-0 bg-slate-950/30"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative h-full w-[252px]">
            <Sidebar />
            <button
              aria-label="Close menu"
              className="absolute right-3 top-3 rounded-md p-2 text-slate-500 hover:bg-slate-100"
              onClick={() => setMenuOpen(false)}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>
      )}
      <div className="lg:pl-[252px]">
        <header className="sticky top-0 z-20 flex h-16 items-center border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <button
            aria-label="Open menu"
            className="mr-3 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="size-5" />
          </button>
          <p className="hidden min-w-28 text-sm font-medium text-slate-700 sm:block">
            {titleForPath(location.pathname)}
          </p>
          <form
            className="mx-auto w-full max-w-md sm:w-80"
            onSubmit={(event) => {
              event.preventDefault();
              if (search.trim()) navigate(`/cases?q=${encodeURIComponent(search.trim())}`);
            }}
          >
            <SearchInput value={search} onChange={setSearch} placeholder="Search cases..." />
          </form>
          <button
            onClick={() => navigate("/notifications")}
            aria-label="Notifications"
            className="relative ml-3 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <Bell className="size-5" />
            <span className="absolute right-1.5 top-1.5 size-2 rounded-full border-2 border-white bg-blue-600" />
          </button>
        </header>
        <main className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
