import {
  AlertCircle,
  Lock,
  RefreshCw,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { adminApi } from "../api";
import { formatDateTime } from "../components/ApplicationBadges";
import { RoleBadge } from "../components/Navbar";
import PageTransition from "../components/PageTransition";

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg shadow-stone-900/5">
      <p className="font-semibold text-[#111827]">{label}</p>
      <div className="mt-1 space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.dataKey}
            className="flex items-center justify-between gap-4 text-stone-600"
          >
            <span>{entry.name}</span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const ACTION_OPTIONS = [
  "APPLICATION_SUBMITTED",
  "APPLICATION_APPROVED",
  "APPLICATION_REJECTED",
];

export default function AdminDashboardPage() {
  const [summary, setSummary] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [users, setUsers] = useState([]);

  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [sumData, logsData, usersData] = await Promise.all([
        adminApi.summary(),
        adminApi.auditLogs({ action: actionFilter, limit: 100 }),
        adminApi.users(),
      ]);
      setSummary(sumData);
      setAuditLogs(logsData);
      setUsers(usersData);
    } catch (err) {
      setError(err.message || "Could not load audit dashboard.");
    } finally {
      setLoading(false);
    }
  }, [actionFilter]);

  const reloadLogsOnly = useCallback(async (nextAction) => {
    setLogsLoading(true);
    try {
      const logsData = await adminApi.auditLogs({ action: nextAction, limit: 100 });
      setAuditLogs(logsData);
    } catch (err) {
      setError(err.message || "Could not filter audit logs.");
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleActionFilterChange(nextAction) {
    setActionFilter(nextAction);
    reloadLogsOnly(nextAction);
  }

  const usersChartData = summary
    ? [
        { name: "Student", Count: summary.users_by_role.STUDENT || 0 },
        { name: "Organizer", Count: summary.users_by_role.ORGANIZER || 0 },
        { name: "Faculty", Count: summary.users_by_role.FACULTY || 0 },
        { name: "Admin", Count: summary.users_by_role.ADMIN || 0 },
      ]
    : [];

  const appsChartData = summary
    ? [
        { name: "Standard OD", Count: summary.applications_by_type.STANDARD_OD || 0 },
        { name: "Present OD", Count: summary.applications_by_type.PRESENT_OD || 0 },
        { name: "Medical Leave", Count: summary.applications_by_type.MEDICAL_LEAVE || 0 },
      ]
    : [];

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[#111827] sm:text-5xl">
            Audit logs
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Portal totals, user directory, and approval history.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh logs
        </button>
      </div>

      <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
        <Lock className="h-4 w-4 shrink-0 text-[#059669]" />
        <span>
          Medical reasons and certificates stay restricted to the student and assigned
          faculty advisor.
        </span>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-rose-200 bg-white p-10 text-center"
        >
          <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
          <p className="mt-2 text-sm font-semibold text-[#111827]">{error}</p>
          <button
            type="button"
            onClick={loadAll}
            className="mt-4 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {/* Varied asymmetric summary banner */}
          <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {loading || !summary ? (
              <>
                <div className="h-48 animate-pulse rounded-3xl bg-stone-200/70 lg:col-span-5" />
                <div className="h-48 animate-pulse rounded-3xl bg-white lg:col-span-7" />
              </>
            ) : (
              <>
                <div className="rounded-3xl bg-[#065F46] p-7 text-white lg:col-span-5">
                  <p className="text-sm font-medium text-emerald-100">
                    Total applications
                  </p>
                  <p className="mt-2 font-display text-6xl font-bold tracking-tight tabular-nums">
                    {summary.total_applications}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-4 border-t border-white/15 pt-4 text-sm text-emerald-50 tabular-nums">
                    <span>{summary.applications_by_status.PENDING || 0} pending</span>
                    <span>{summary.applications_by_status.APPROVED || 0} approved</span>
                    <span>{summary.conflict_flagged_applications} flagged</span>
                  </div>
                </div>

                <dl className="grid grid-cols-2 divide-y divide-stone-100 overflow-hidden rounded-3xl border border-stone-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 lg:col-span-7">
                  <div className="flex flex-col justify-between p-6">
                    <dt className="text-sm text-stone-500">Users</dt>
                    <dd className="mt-4 font-display text-4xl font-bold text-[#111827] tabular-nums">
                      {summary.total_users}
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between p-6">
                    <dt className="text-sm text-stone-500">Events</dt>
                    <dd className="mt-4 font-display text-4xl font-bold text-[#111827] tabular-nums">
                      {summary.published_events}
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between p-6">
                    <dt className="text-sm text-stone-500">Registrations</dt>
                    <dd className="mt-4 font-display text-4xl font-bold text-[#059669] tabular-nums">
                      {summary.total_registrations}
                    </dd>
                  </div>
                  <div className="flex flex-col justify-between p-6">
                    <dt className="text-sm text-stone-500">Audit entries</dt>
                    <dd className="mt-4 font-display text-4xl font-bold text-[#EA580C] tabular-nums">
                      {summary.total_audit_logs}
                    </dd>
                  </div>
                </dl>
              </>
            )}
          </section>

          {/* Charts */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-3xl border border-stone-200 bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Applications by type
              </h2>
              <div className="mt-4 h-[220px]">
                {loading || !summary ? (
                  <div className="h-full animate-pulse rounded-xl bg-stone-100" />
                ) : summary.total_applications === 0 ? (
                  <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] text-sm text-stone-500">
                    No applications yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={appsChartData}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: "#44403C", fontSize: 12 }} axisLine={{ stroke: "#E7E5E4" }} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: "#78716C", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F5F5F4" }} />
                      <Bar dataKey="Count" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={46} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Accounts by role
              </h2>
              <div className="mt-4 h-[220px]">
                {loading || !summary ? (
                  <div className="h-full animate-pulse rounded-xl bg-stone-100" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={usersChartData}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: "#44403C", fontSize: 12 }} axisLine={{ stroke: "#E7E5E4" }} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: "#78716C", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F5F5F4" }} />
                      <Bar dataKey="Count" fill="#EA580C" radius={[6, 6, 0, 0]} maxBarSize={46} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Audit Trail Table */}
          <section className="mt-6 overflow-hidden rounded-3xl border border-stone-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Audit trail
              </h2>
              <div className="flex items-center gap-2">
                <select
                  value={actionFilter}
                  onChange={(e) => handleActionFilterChange(e.target.value)}
                  aria-label="Filter audit logs by action"
                  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#059669] focus:outline-none"
                >
                  <option value="">All actions</option>
                  {ACTION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {actionFilter && (
                  <button
                    type="button"
                    onClick={() => handleActionFilterChange("")}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm text-stone-600 hover:bg-stone-100"
                  >
                    <X className="h-4 w-4" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            {loading || logsLoading ? (
              <div className="space-y-2 p-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded-lg bg-stone-100" />
                ))}
              </div>
            ) : auditLogs.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-stone-500">
                No audit entries recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-[#FAF9F5] text-xs font-semibold text-stone-600">
                    <tr>
                      <th className="px-5 py-3">Time</th>
                      <th className="px-5 py-3">Actor</th>
                      <th className="px-5 py-3">Action</th>
                      <th className="px-5 py-3">Target</th>
                      <th className="px-5 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-stone-50/70">
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-stone-500 tabular-nums">
                          {formatDateTime(log.created_at)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-[#111827]">
                              {log.actor_name}
                            </span>
                            <RoleBadge role={log.actor_role} />
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-xs font-semibold text-[#111827]">
                          {log.action}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-stone-500">
                          {log.target_type} #{log.target_id}
                        </td>
                        <td className="px-5 py-3 text-stone-600">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* User Directory */}
          <section className="mt-6 overflow-hidden rounded-3xl border border-stone-200 bg-white">
            <div className="border-b border-stone-100 px-6 py-4">
              <h2 className="font-display text-lg font-bold text-[#111827]">
                User directory
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-[#FAF9F5] text-xs font-semibold text-stone-600">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">ID</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">Advisor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-stone-50/70">
                      <td className="whitespace-nowrap px-5 py-3 font-medium text-[#111827]">
                        {u.name}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-stone-600">
                        {u.roll_or_emp_id}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-stone-600">
                        {u.email}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <RoleBadge role={u.role} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-stone-600">
                        {u.department}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-stone-500">
                        {u.advisor_name || "None"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </PageTransition>
  );
}
