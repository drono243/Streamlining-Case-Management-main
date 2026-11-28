import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Button, PageHeader } from "../components/ui";
import { notifications as initialNotifications } from "../data/demoData";

export function NotificationsPage() {
  const [notifications, setNotifications] = useState(initialNotifications);
  const markAllRead = () =>
    setNotifications((items) => items.map((item) => ({ ...item, unread: false })));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Review recent updates from across your workspace."
        action={
          <Button variant="secondary" onClick={markAllRead}>
            <CheckCheck className="size-4" /> Mark all read
          </Button>
        }
      />
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="divide-y divide-slate-100">
          {notifications.map((notification) => (
            <button
              key={notification.id}
              onClick={() =>
                setNotifications((items) =>
                  items.map((item) =>
                    item.id === notification.id ? { ...item, unread: false } : item,
                  ),
                )
              }
              className={`flex w-full gap-4 p-5 text-left hover:bg-slate-50 ${notification.unread ? "bg-blue-50/40" : ""}`}
            >
              <div className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <Bell className="size-4" />
                {notification.unread && (
                  <span className="absolute right-0 top-0 size-2.5 rounded-full border-2 border-white bg-blue-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-slate-900">{notification.title}</p>
                  <p className="shrink-0 text-xs text-slate-400">{notification.time}</p>
                </div>
                <p className="mt-1 text-sm text-slate-500">{notification.detail}</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
