import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bell,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { applicationsApi, dashboardApi, eventsApi } from "../api";
import { formatDateTime } from "../components/ApplicationBadges";
import DashboardChart from "../components/DashboardChart";
import PageTransition from "../components/PageTransition";
import { useAuth } from "../context/AuthContext";

const CHART_META_BY_ROLE = {
  STUDENT: {
    title: "Your applications",
    legend: [
      { label: "Pending", color: "#EA580C" },
      { label: "Approved", color: "#059669" },
      { label: "Rejected", color: "#E11D48" },
    ],
  },
  FACULTY: {
    title: "Assigned requests",
    legend: [
      { label: "Pending", color: "#EA580C" },
      { label: "Approved", color: "#059669" },
      { label: "Rejected", color: "#E11D48" },
    ],
  },
  ORGANIZER: {
    title: "Seats filled per event",
    legend: [
      { label: "Registered", color: "#059669" },
      { label: "Open", color: "#D6D3D1" },
    ],
  },
  ADMIN: {
    title: "Portal totals",
    legend: [{ label: "Count", color: "#059669" }],
  },
};

const PRIMARY_ACTION_BY_ROLE = {
  STUDENT: { to: "/applications", label: "Open my applications" },
  FACULTY: { to: "/faculty-queue", label: "Open review queue" },
  ORGANIZER: { to: "/events", label: "Manage campus events" },
  ADMIN: { to: "/admin", label: "Manage users and logs" },
};

export default function DashboardShell() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [chartApps, setChartApps] = useState([]);
  const [chartEvents, setChartEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const ovPromise = dashboardApi.overview();
      const extraPromise =
        user.role === "STUDENT"
          ? applicationsApi.myApplications()
          : user.role === "FACULTY"
            ? applicationsApi.facultyQueue()
            : user.role === "ORGANIZER"
              ? eventsApi.list({ mineOnly: true, includeCancelled: true })
              : Promise.resolve([]);

      const [ovData, extraData] = await Promise.all([ovPromise, extraPromise]);
      setOverview(ovData);
      if (user.role === "STUDENT" || user.role === "FACULTY") {
        setChartApps(extraData);
      } else if (user.role === "ORGANIZER") {
        setChartEvents(extraData);
      }
    } catch (err) {
      setError(err.message || "Could not load overview.");
    } finally {
      setLoading(false);
    }
  }, [user.role]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const chartMeta = CHART_META_BY_ROLE[user.role] || CHART_META_BY_ROLE.ADMIN;
  const primaryAction =
    PRIMARY_ACTION_BY_ROLE[user.role] || PRIMARY_ACTION_BY_ROLE.STUDENT;

  const stats = overview?.stats || [];
  const heroStat =
    user.role === "FACULTY"
      ? stats.find((s) => s.label === "Pending Review") || stats[0]
      : user.role === "STUDENT"
        ? stats.find((s) => s.label === "Pending Applications") || stats[0]
        : stats[0];
  const sideStats = stats.filter((s) => s !== heroStat);

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Bold editorial header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[#111827] sm:text-5xl">
            Hello, {user.name.split(" ")[0]}
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            {user.department} ·{" "}
            <span className="font-mono text-stone-700">{user.roll_or_emp_id}</span>
            {user.organization ? ` · ${user.organization}` : ""}
            {user.advisor_name ? ` · Advisor: ${user.advisor_name}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            to={primaryAction.to}
            className="inline-flex items-center gap-2 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#047857]"
          >
            {primaryAction.label}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Asymmetric Primary Summary Panel + Chart */}
      {loading ? (
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-80 animate-pulse rounded-3xl bg-stone-200/70 lg:col-span-5" />
          <div className="h-80 animate-pulse rounded-3xl bg-white lg:col-span-7" />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="rounded-xl bg-rose-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-800"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <section className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Prominent emerald summary panel + compact stacked dividers */}
            <div className="flex flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white lg:col-span-5">
              {heroStat && (
                <div className="bg-[#065F46] px-7 py-7 text-white">
                  <p className="text-sm font-medium text-emerald-100">
                    {heroStat.label}
                  </p>
                  <p className="mt-2 font-display text-6xl font-bold tracking-tight tabular-nums">
                    {heroStat.value}
                  </p>
                </div>
              )}

              <dl className="divide-y divide-stone-100 px-7 py-2">
                {sideStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="flex items-center justify-between py-4"
                  >
                    <dt className="text-sm text-stone-600">{stat.label}</dt>
                    <dd
                      className={`font-display text-2xl font-bold tabular-nums ${
                        stat.label.toLowerCase().includes("overlap") && stat.value > 0
                          ? "text-[#EA580C]"
                          : stat.tone === "emerald"
                            ? "text-[#059669]"
                            : stat.tone === "red"
                              ? "text-rose-600"
                              : "text-[#111827]"
                      }`}
                    >
                      {stat.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Chart Panel */}
            <div className="flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-7 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-[#111827]">
                  {chartMeta.title}
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-stone-600">
                  {chartMeta.legend.map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-6">
                <DashboardChart
                  role={user.role}
                  stats={stats}
                  applications={chartApps}
                  events={chartEvents}
                />
              </div>
            </div>
          </section>

          {/* Bottom Asymmetric Feed: Activity Timeline + Notifications */}
          <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-3xl border border-stone-200 bg-white p-7 lg:col-span-7">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#111827]">
                <Activity className="h-5 w-5 text-[#059669]" />
                Recent activity
              </h2>

              {!overview || overview.recent_activity.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] px-4 py-8 text-center text-sm text-stone-500">
                  No activity recorded yet.
                </p>
              ) : (
                <ol className="relative mt-5 space-y-4 border-l border-stone-200 pl-5">
                  {overview.recent_activity.map((entry) => (
                    <li key={entry.id} className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#EA580C] ring-4 ring-white"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#111827]">
                          {entry.action}
                        </span>
                        <span className="font-mono text-xs text-stone-400 tabular-nums">
                          {formatDateTime(entry.created_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-stone-600">{entry.details}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-7 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#111827]">
                  <Bell className="h-5 w-5 text-[#EA580C]" />
                  Notifications
                </h2>
                {overview?.unread_notifications_count > 0 && (
                  <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-[#EA580C] tabular-nums">
                    {overview.unread_notifications_count} unread
                  </span>
                )}
              </div>

              {!overview || overview.recent_notifications.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] px-4 py-8 text-center text-sm text-stone-500">
                  No notifications yet.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-stone-100">
                  {overview.recent_notifications.map((notif) => (
                    <li key={notif.id} className="py-3.5 first:pt-0 last:pb-0">
                      <p
                        className={`text-sm leading-snug ${
                          notif.is_read
                            ? "text-stone-600"
                            : "font-medium text-[#111827]"
                        }`}
                      >
                        {notif.message}
                      </p>
                      <p className="mt-1 font-mono text-xs text-stone-400 tabular-nums">
                        {formatDateTime(notif.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </PageTransition>
  );
}
