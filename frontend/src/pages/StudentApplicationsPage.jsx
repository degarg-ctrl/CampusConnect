import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  Eye,
  FileText,
  Plus,
  QrCode,
  RefreshCw,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { applicationsApi } from "../api";
import {
  APP_TYPE_META,
  ApplicationStatusBadge,
  ApplicationTypeBadge,
  formatDateRange,
  formatDateTime,
} from "../components/ApplicationBadges";
import ApplyApplicationModal from "../components/ApplyApplicationModal";
import PageTransition from "../components/PageTransition";
import PdfPreviewModal from "../components/PdfPreviewModal";
import PrintableSlip from "../components/PrintableSlip";

function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-3xl border border-stone-200 bg-white p-6">
      <div className="h-5 w-32 rounded-full bg-stone-200" />
      <div className="mt-4 h-4 w-1/3 rounded bg-stone-200" />
      <div className="mt-2 h-4 w-full rounded bg-stone-100" />
    </div>
  );
}

export default function StudentApplicationsPage() {
  const [applications, setApplications] = useState([]);
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showApplyModal, setShowApplyModal] = useState(false);
  const [previewApp, setPreviewApp] = useState(null);
  const [slipApp, setSlipApp] = useState(null);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await applicationsApi.myApplications({
        appType: typeFilter,
        status: statusFilter,
      });
      setApplications(data);
    } catch (err) {
      setError(err.message || "Could not load applications.");
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  async function handleSubmitted(created) {
    setShowApplyModal(false);
    if (created.has_conflict_warning) {
      toast.warning(`Submitted ${created.verification_token} with overlap warning`, {
        description: created.conflict_warning_message || "Overlaps another request.",
        duration: 6000,
      });
    } else {
      toast.success(`Submitted ${created.verification_token} to ${created.reviewer_name}`);
    }
    await fetchApplications();
  }

  const hasFilters = Boolean(typeFilter || statusFilter);

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[#111827] sm:text-5xl">
            Applications
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Track OD and medical leave requests and print QR slips.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchApplications}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowApplyModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857]"
          >
            <Plus className="h-4 w-4" />
            New leave application
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-7 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 sm:flex-row sm:items-center">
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
            {applications.length} {applications.length === 1 ? "item" : "items"}
          </span>
        )}
      </div>

      {/* Applications List */}
      <div className="mt-6 space-y-4">
        {loading ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white p-10 text-center"
          >
            <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
            <p className="mt-3 text-sm font-semibold text-[#111827]">{error}</p>
            <button
              type="button"
              onClick={fetchApplications}
              className="mt-4 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
            >
              Try again
            </button>
          </div>
        ) : applications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <FileText className="mx-auto h-6 w-6 text-stone-300" />
            <h2 className="mt-3 font-display text-xl font-bold text-[#111827]">
              {hasFilters ? "No matching applications" : "No applications yet"}
            </h2>
            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setTypeFilter("");
                  setStatusFilter("");
                }}
                className="mt-4 rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowApplyModal(true)}
                className="mt-4 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
              >
                Submit leave application
              </button>
            )}
          </div>
        ) : (
          applications.map((app) => (
            <article
              key={app.id}
              className="rounded-3xl border border-stone-200 bg-white p-6 transition-colors hover:border-stone-300"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ApplicationTypeBadge appType={app.app_type} />
                  <ApplicationStatusBadge status={app.status} />
                  <span className="rounded-lg bg-stone-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#111827]">
                    {app.verification_token}
                  </span>
                  {app.has_conflict_warning && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-medium text-[#EA580C] ring-1 ring-inset ring-orange-200">
                      <AlertTriangle className="h-3 w-3" />
                      Overlap warning
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs text-stone-400 tabular-nums">
                  {formatDateTime(app.created_at)}
                </span>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-stone-600">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#111827] tabular-nums">
                  <CalendarDays className="h-3.5 w-3.5 text-stone-400" />
                  {formatDateRange(app.start_date, app.end_date)}
                </span>
                {app.event_title && <span>Event: {app.event_title}</span>}
                <span>Advisor: {app.reviewer_name}</span>
              </div>

              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-700">
                {app.reason}
              </p>

              {app.has_conflict_warning && (
                <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-950">
                  <p className="font-semibold">
                    {app.conflict_warning_message || "Overlaps an active request."}
                  </p>
                  {app.conflicting_applications?.length > 0 && (
                    <ul className="mt-1 space-y-0.5 font-mono text-orange-900">
                      {app.conflicting_applications.map((item) => (
                        <li key={item.id}>
                          {item.verification_token}:{" "}
                          {APP_TYPE_META[item.app_type]?.label || item.app_type},{" "}
                          {item.start_date} to {item.end_date} ({item.status})
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {app.status !== "PENDING" && (
                <div className="mt-3 rounded-2xl border border-stone-200 bg-[#FAF9F5] px-4 py-3 text-sm text-stone-700">
                  <span className="font-semibold text-[#111827]">Remark:</span>{" "}
                  {app.faculty_remark || "None."}
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
                <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                  <FileText className="h-3.5 w-3.5 text-stone-400" />
                  {app.has_proof ? "PDF attached" : "No PDF attached"}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlipApp(app)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#047857]"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Print QR verification slip
                  </button>
                  {app.has_proof && (
                    <button
                      type="button"
                      onClick={() => setPreviewApp(app)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] hover:bg-stone-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview PDF proof
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      {showApplyModal && (
        <ApplyApplicationModal
          onClose={() => setShowApplyModal(false)}
          onSubmitted={handleSubmitted}
        />
      )}

      {previewApp && (
        <PdfPreviewModal
          application={previewApp}
          onClose={() => setPreviewApp(null)}
        />
      )}

      {slipApp && (
        <PrintableSlip
          application={slipApp}
          onClose={() => setSlipApp(null)}
        />
      )}
    </PageTransition>
  );
}
