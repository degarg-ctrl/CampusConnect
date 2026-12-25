import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  ClipboardCheck,
  FileText,
  QrCode,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { applicationsApi } from "../api";
import {
  ApplicationStatusBadge,
  ApplicationTypeBadge,
  formatDateRange,
} from "../components/ApplicationBadges";
import PageTransition from "../components/PageTransition";
import ReviewApplicationModal from "../components/ReviewApplicationModal";

function TableSkeleton() {
  return (
    <div className="animate-pulse divide-y divide-stone-100 rounded-3xl border border-stone-200 bg-white">
      {[1, 2, 3].map((row) => (
        <div key={row} className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="h-4 w-28 rounded bg-stone-200" />
          <div className="h-4 w-36 rounded bg-stone-100" />
          <div className="h-5 w-20 rounded-full bg-stone-100" />
          <div className="h-8 w-24 rounded-xl bg-stone-200" />
        </div>
      ))}
    </div>
  );
}

export default function FacultyQueuePage() {
  const [applications, setApplications] = useState([]);
  const [advisees, setAdvisees] = useState([]);
  const [adviseesLoading, setAdviseesLoading] = useState(true);
  const [adviseesError, setAdviseesError] = useState("");
  const [summaryCounts, setSummaryCounts] = useState({
    pending: 0,
    approved: 0,
    rejected: 0,
    conflicts: 0,
  });
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedApp, setSelectedApp] = useState(null);

  const loadAdvisees = useCallback(async () => {
    setAdviseesLoading(true);
    setAdviseesError("");
    try {
      const list = await applicationsApi.advisees();
      setAdvisees(list);
    } catch (err) {
      setAdviseesError(err.message || "Could not load assigned students.");
    } finally {
      setAdviseesLoading(false);
    }
  }, []);

  const loadSummaryCounts = useCallback(async () => {
    try {
      const all = await applicationsApi.facultyQueue();
      setSummaryCounts({
        pending: all.filter((a) => a.status === "PENDING").length,
        approved: all.filter((a) => a.status === "APPROVED").length,
        rejected: all.filter((a) => a.status === "REJECTED").length,
        conflicts: all.filter(
          (a) => a.has_conflict_warning && a.status === "PENDING"
        ).length,
      });
    } catch {
      // Main fetch reports errors visibly.
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await applicationsApi.facultyQueue({
        appType: typeFilter,
        status: statusFilter,
      });
      setApplications(data);
      if (!typeFilter && !statusFilter) {
        setSummaryCounts({
          pending: data.filter((a) => a.status === "PENDING").length,
          approved: data.filter((a) => a.status === "APPROVED").length,
          rejected: data.filter((a) => a.status === "REJECTED").length,
          conflicts: data.filter(
            (a) => a.has_conflict_warning && a.status === "PENDING"
          ).length,
        });
      }
    } catch (err) {
      setError(err.message || "Could not load review queue.");
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    loadAdvisees();
  }, [loadAdvisees]);

  useEffect(() => {
    if (typeFilter || statusFilter) loadSummaryCounts();
  }, [typeFilter, statusFilter, loadSummaryCounts]);

  async function handleDecided(updated) {
    setSelectedApp(null);
    toast.success(`${updated.verification_token} marked ${updated.status}`);
    await Promise.all([fetchQueue(), loadSummaryCounts(), loadAdvisees()]);
  }

  const hasFilters = Boolean(typeFilter || statusFilter);

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[#111827] sm:text-5xl">
            Review queue
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Select a row to inspect proof PDFs and record a decision.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            Promise.all([fetchQueue(), loadSummaryCounts(), loadAdvisees()])
          }
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh queue
        </button>
      </div>

      {/* Single editorial summary strip (no matching icon boxes) */}
      <div className="mt-7 grid grid-cols-1 overflow-hidden rounded-3xl border border-stone-200 bg-white sm:grid-cols-12">
        <div className="bg-[#065F46] px-6 py-5 text-white sm:col-span-4">
          <p className="text-sm text-emerald-100">Pending review</p>
          <p className="mt-1 font-display text-5xl font-bold tabular-nums">
            {summaryCounts.pending}
          </p>
        </div>
        <dl className="grid grid-cols-3 divide-x divide-stone-100 sm:col-span-8">
          <div className="flex flex-col justify-center px-5 py-5">
            <dt className="text-xs text-stone-500 sm:text-sm">Overlaps</dt>
            <dd className="mt-1 font-display text-3xl font-bold text-[#EA580C] tabular-nums">
              {summaryCounts.conflicts}
            </dd>
          </div>
          <div className="flex flex-col justify-center px-5 py-5">
            <dt className="text-xs text-stone-500 sm:text-sm">Approved</dt>
            <dd className="mt-1 font-display text-3xl font-bold text-[#059669] tabular-nums">
              {summaryCounts.approved}
            </dd>
          </div>
          <div className="flex flex-col justify-center px-5 py-5">
            <dt className="text-xs text-stone-500 sm:text-sm">Rejected</dt>
            <dd className="mt-1 font-display text-3xl font-bold text-rose-600 tabular-nums">
              {summaryCounts.rejected}
            </dd>
          </div>
        </dl>
      </div>

      {/* Filters */}
      <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 sm:flex-row sm:items-center">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          aria-label="Filter by application type"
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#059669] focus:outline-none sm:w-52"
        >
          <option value="">All types</option>
          <option value="STANDARD_OD">Standard OD</option>
          <option value="PRESENT_OD">Present OD</option>
          <option value="MEDICAL_LEAVE">Medical Leave</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#059669] focus:outline-none sm:w-44"
        >
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setTypeFilter("");
              setStatusFilter("");
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
            Clear filters
          </button>
        )}

        {!loading && !error && (
          <span className="ml-auto hidden font-mono text-xs text-stone-400 tabular-nums sm:inline">
            {applications.length} {applications.length === 1 ? "request" : "requests"}
          </span>
        )}
      </div>

      {/* Table / Mobile Cards */}
      <div className="mt-5">
        {loading ? (
          <TableSkeleton />
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white p-10 text-center"
          >
            <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
            <p className="mt-3 text-sm font-semibold text-[#111827]">{error}</p>
            <button
              type="button"
              onClick={fetchQueue}
              className="mt-4 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
            >
              Try again
            </button>
          </div>
        ) : applications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <ClipboardCheck className="mx-auto h-6 w-6 text-stone-300" />
            <h2 className="mt-3 font-display text-xl font-bold text-[#111827]">
              {hasFilters ? "No matching requests" : "Queue is empty"}
            </h2>
          </div>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-3xl border border-stone-200 bg-white md:block">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                  <thead className="bg-[#FAF9F5] text-xs font-semibold text-stone-600">
                    <tr>
                      <th className="px-5 py-3.5">Token</th>
                      <th className="px-5 py-3.5">Student</th>
                      <th className="px-5 py-3.5">Type</th>
                      <th className="px-5 py-3.5">Dates</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">PDF</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 bg-white">
                    {applications.map((app) => (
                      <tr
                        key={app.id}
                        onClick={() => setSelectedApp(app)}
                        className="cursor-pointer transition-colors hover:bg-stone-50/80"
                      >
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <span className="font-mono text-xs font-semibold text-[#111827]">
                            {app.verification_token}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#111827]">
                            {app.student_name}
                          </p>
                          <p className="font-mono text-xs text-stone-500">
                            {app.student_roll_no}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <ApplicationTypeBadge appType={app.app_type} />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-stone-700 tabular-nums">
                          {formatDateRange(app.start_date, app.end_date)}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ApplicationStatusBadge status={app.status} />
                            {app.has_conflict_warning && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-[#EA580C] ring-1 ring-inset ring-orange-200">
                                <AlertTriangle className="h-3 w-3" />
                                Overlap
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-xs text-stone-500">
                          {app.has_proof ? (
                            <span className="inline-flex items-center gap-1 font-medium text-[#065F46]">
                              <FileText className="h-3.5 w-3.5" />
                              PDF
                            </span>
                          ) : (
                            "None"
                          )}
                        </td>
                        <td
                          className="whitespace-nowrap px-5 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-2">
                            <Link
                              to={`/verify/${encodeURIComponent(app.verification_token)}`}
                              title="Open QR verification pass"
                              aria-label="Open QR verification pass"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-500 hover:bg-stone-50 hover:text-[#059669]"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => setSelectedApp(app)}
                              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                                app.status === "PENDING"
                                  ? "bg-[#059669] text-white hover:bg-[#047857]"
                                  : "border border-stone-200 bg-white text-[#111827] hover:bg-stone-50"
                              }`}
                            >
                              {app.status === "PENDING" ? "Review request" : "View details"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3 md:hidden">
              {applications.map((app) => (
                <article
                  key={app.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#111827]">
                      {app.verification_token}
                    </span>
                    <ApplicationStatusBadge status={app.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <ApplicationTypeBadge appType={app.app_type} />
                    {app.has_conflict_warning && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-[#EA580C] ring-1 ring-inset ring-orange-200">
                        <AlertTriangle className="h-3 w-3" />
                        Overlap
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm font-semibold text-[#111827]">
                    {app.student_name}{" "}
                    <span className="font-mono text-xs font-normal text-stone-500">
                      ({app.student_roll_no})
                    </span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-stone-600 tabular-nums">
                    <CalendarDays className="h-3.5 w-3.5 text-stone-400" />
                    {formatDateRange(app.start_date, app.end_date)}
                  </p>
                  <div className="mt-3 flex items-center gap-2 border-t border-stone-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedApp(app)}
                      className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold ${
                        app.status === "PENDING"
                          ? "bg-[#059669] text-white"
                          : "border border-stone-200 bg-white text-[#111827]"
                      }`}
                    >
                      {app.status === "PENDING" ? "Review request" : "View details"}
                    </button>
                    <Link
                      to={`/verify/${encodeURIComponent(app.verification_token)}`}
                      className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white p-2 text-stone-600"
                      aria-label="Open QR verification pass"
                    >
                      <QrCode className="h-4 w-4" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Assigned Students (strictly scoped to this faculty advisor) */}
      <section className="mt-8 overflow-hidden rounded-3xl border border-stone-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-[#059669]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Assigned students
              </h2>
              <p className="text-xs text-stone-500">
                Students assigned directly to you for mentoring and leave review.
              </p>
            </div>
          </div>
          {!adviseesLoading && !adviseesError && (
            <span className="font-mono text-xs text-stone-400 tabular-nums">
              {advisees.length} {advisees.length === 1 ? "student" : "students"}
            </span>
          )}
        </div>

        {adviseesLoading ? (
          <div className="space-y-2 p-6">
            {[1, 2].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-stone-100" />
            ))}
          </div>
        ) : adviseesError ? (
          <div className="px-6 py-8 text-center text-sm text-rose-700">
            {adviseesError}
          </div>
        ) : advisees.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-stone-500">
            No students are assigned to your account yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
              <thead className="bg-[#FAF9F5] text-xs font-semibold text-stone-600">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Roll no.</th>
                  <th className="px-5 py-3">Department / Term</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3 text-right">Requests</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {advisees.map((student) => (
                  <tr key={student.id} className="hover:bg-stone-50/70">
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#111827]">{student.name}</p>
                      {student.bio && (
                        <p className="max-w-xs truncate text-xs text-stone-500">
                          {student.bio}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-stone-700">
                      {student.roll_or_emp_id}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <p className="text-stone-700">{student.department}</p>
                      {(student.semester_or_year || student.section) && (
                        <p className="text-xs text-stone-500">
                          {[student.semester_or_year, student.section]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <p className="font-mono text-xs text-stone-600">
                        {student.email}
                      </p>
                      {student.phone && (
                        <p className="font-mono text-xs text-stone-400">
                          {student.phone}
                        </p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-xs tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        <span className="rounded-full bg-orange-50 px-2 py-0.5 font-medium text-[#EA580C]">
                          {student.pending_count} pending
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-[#065F46]">
                          {student.approved_count} approved
                        </span>
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600">
                          {student.rejected_count} rejected
                        </span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedApp && (
        <ReviewApplicationModal
          application={selectedApp}
          onClose={() => setSelectedApp(null)}
          onDecided={handleDecided}
        />
      )}
    </PageTransition>
  );
}
