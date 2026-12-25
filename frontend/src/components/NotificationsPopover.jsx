import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Bell, Check, CheckCheck, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { notificationsApi } from "../api";
import { formatDateTime } from "./ApplicationBadges";

export default function NotificationsPopover() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef(null);

  const loadNotifications = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const res = await notificationsApi.list(20);
      setItems(res.items || []);
      setUnreadCount(res.unread_count || 0);
    } catch (err) {
      if (!silent) setError(err.message || "Could not load notifications.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications({ silent: true });
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return undefined;
    loadNotifications();

    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open, loadNotifications]);

  async function handleMarkRead(notificationId) {
    setBusyId(notificationId);
    try {
      const updated = await notificationsApi.markRead(notificationId);
      setItems((prev) =>
        prev.map((item) => (item.id === notificationId ? updated : item))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      toast.error(err.message || "Could not update notification.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true);
    try {
      await notificationsApi.markAllRead();
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
      toast.success("All notifications marked as read.");
    } catch (err) {
      toast.error(err.message || "Could not mark notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-[#111827] transition-colors hover:border-stone-300 hover:bg-stone-50"
      >
        <Bell className="h-[18px] w-[18px]" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#EA580C] px-1 font-mono text-xs font-semibold text-white ring-2 ring-white tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            role="region"
            aria-label="Notifications panel"
            className="absolute right-0 z-40 mt-2 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl shadow-stone-900/10"
          >
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[#111827]">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-[#EA580C] tabular-nums">
                    {unreadCount} unread
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    disabled={markingAll}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#065F46] hover:bg-emerald-50 disabled:opacity-60"
                  >
                    {markingAll ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5" />
                    )}
                    Mark all as read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadNotifications()}
                  disabled={loading}
                  className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-50"
                  aria-label="Refresh notifications"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto">
              {loading && items.length === 0 ? (
                <div className="space-y-3 p-4">
                  {[1, 2].map((i) => (
                    <div key={i} className="animate-pulse space-y-2">
                      <div className="h-3.5 w-5/6 rounded bg-stone-200" />
                      <div className="h-3 w-1/3 rounded bg-stone-100" />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="p-5 text-center">
                  <AlertCircle className="mx-auto h-5 w-5 text-rose-600" />
                  <p className="mt-1.5 text-sm text-rose-700">{error}</p>
                  <button
                    type="button"
                    onClick={() => loadNotifications()}
                    className="mt-3 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
                  >
                    Try again
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <Bell className="mx-auto h-5 w-5 text-stone-300" />
                  <p className="mt-2 text-sm font-semibold text-[#111827]">
                    No notifications yet
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className={`px-4 py-3 ${
                        item.is_read ? "bg-white" : "bg-emerald-50/40"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2">
                          <span
                            className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                              item.is_read ? "bg-stone-300" : "bg-[#EA580C]"
                            }`}
                          />
                          <div>
                            <p
                              className={`text-sm leading-snug ${
                                item.is_read
                                  ? "text-stone-600"
                                  : "font-medium text-[#111827]"
                              }`}
                            >
                              {item.message}
                            </p>
                            <p className="mt-1 font-mono text-xs text-stone-400 tabular-nums">
                              {formatDateTime(item.created_at)}
                            </p>
                          </div>
                        </div>

                        {!item.is_read && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(item.id)}
                            disabled={busyId === item.id}
                            title="Mark as read"
                            aria-label="Mark notification as read"
                            className="shrink-0 rounded-lg p-1 text-stone-400 hover:bg-white hover:text-[#059669] disabled:opacity-50"
                          >
                            {busyId === item.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
