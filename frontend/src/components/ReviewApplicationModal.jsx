import { motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { applicationsApi } from "../api";
import {
  APP_TYPE_META,
  ApplicationStatusBadge,
  ApplicationTypeBadge,
  formatDateRange,
  formatDateTime,
} from "./ApplicationBadges";
import { EmbeddedPdfViewer } from "./PdfPreviewModal";

export default function ReviewApplicationModal({ application, onClose, onDecided }) {
  const [remark, setRemark] = useState(application.faculty_remark || "");
  const [error, setError] = useState("");
  const [submittingDecision, setSubmittingDecision] = useState(null);

  const isPending = application.status === "PENDING";

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape" && !submittingDecision) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submittingDecision]);

  async function handleDecision(decision) {
    setError("");
    const trimmed = remark.trim();
    if (decision === "REJECTED" && !trimmed) {
      setError("Add a remark before rejecting this request.");
      return;
    }

    setSubmittingDecision(decision);
    try {
      const updated = await applicationsApi.decide(application.id, {
        decision,
        remark: trimmed,
      });
      onDecided(updated);
    } catch (err) {
      setError(err.message || "Could not save decision.");
    } finally {
      setSubmittingDecision(null);
    }
  }

  const timelineSteps = [
    {
      label: "Submitted",
      sub: formatDateTime(application.created_at),
      tone: "emerald",
    },
    {
      label: application.has_conflict_warning ? "Overlap flagged" : "Dates clear",
      sub: application.has_conflict_warning
        ? `${application.conflicting_applications?.length || 1} overlapping active request(s)`
        : "No overlap with active requests",
      tone: application.has_conflict_warning ? "coral" : "emerald",
    },
    {
      label: isPending
        ? "Awaiting decision"
        : application.status === "APPROVED"
          ? "Approved"
          : "Rejected",
      sub: isPending ? "Choose Approve or Reject below" : formatDateTime(application.decided_at),
      tone: isPending
        ? "slate"
        : application.status === "APPROVED"
          ? "emerald"
          : "rose",
    },
  ];

  const dotColors = {
    emerald: "bg-[#059669] ring-emerald-100",
    coral: "bg-[#EA580C] ring-orange-100",
    rose: "bg-rose-600 ring-rose-100",
    slate: "bg-stone-300 ring-stone-100",
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-stone-900/55 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
      onClick={() => {
        if (!submittingDecision) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl ${
          application.has_proof ? "max-w-[1200px]" : "max-w-2xl"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-100 bg-[#FAF9F5] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ApplicationTypeBadge appType={application.app_type} />
              <ApplicationStatusBadge status={application.status} />
              <span className="rounded-lg bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#111827] ring-1 ring-stone-200">
                {application.verification_token}
              </span>
              {application.has_conflict_warning && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-medium text-[#EA580C] ring-1 ring-inset ring-orange-200">
                  <AlertTriangle className="h-3 w-3" />
                  Overlap warning
                </span>
              )}
            </div>
            <h2
              id="review-modal-title"
              className="mt-2 truncate font-display text-2xl font-bold text-[#111827]"
            >
              {application.student_name}
            </h2>
            <p className="font-mono text-xs text-stone-500">
              {application.student_roll_no} · {application.student_department} · #
              {application.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(submittingDecision)}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-white hover:text-stone-700 disabled:opacity-50"
            aria-label="Close review modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          className={`grid flex-1 overflow-y-auto ${
            application.has_proof ? "grid-cols-1 lg:grid-cols-12" : "grid-cols-1"
          }`}
        >
          <div
            className={`flex flex-col space-y-5 p-6 ${
              application.has_proof ? "lg:col-span-5 lg:border-r lg:border-stone-200" : ""
            }`}
          >
            <dl className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-[#FAF9F5] p-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-stone-500">Date range</dt>
                <dd className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-[#111827] tabular-nums">
                  <CalendarDays className="h-3.5 w-3.5 text-stone-400" />
                  {formatDateRange(application.start_date, application.end_date)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-stone-500">Linked event</dt>
                <dd className="mt-1 text-sm font-medium text-[#111827]">
                  {application.event_title || "None"}
                </dd>
              </div>
            </dl>

            {application.has_conflict_warning && (
              <div
                role="status"
                className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-xs text-orange-950"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]" />
                  <div>
                    <p className="font-semibold">Date overlap warning</p>
                    <p className="mt-0.5 text-orange-900">
                      {application.conflict_warning_message ||
                        "Overlaps another active request."}
                    </p>
                    {application.conflicting_applications?.length > 0 && (
                      <ul className="mt-2 space-y-1 border-t border-orange-200 pt-2 font-mono">
                        {application.conflicting_applications.map((item) => (
                          <li key={item.id}>
                            {item.verification_token}:{" "}
                            {APP_TYPE_META[item.app_type]?.label || item.app_type},{" "}
                            {item.start_date} to {item.end_date} ({item.status})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Timeline</h3>
              <ol className="relative mt-3 space-y-3 border-l border-stone-200 pl-5">
                {timelineSteps.map((step) => (
                  <li key={step.label} className="relative">
                    <span
                      aria-hidden="true"
                      className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ${dotColors[step.tone]}`}
                    />
                    <p className="text-xs font-semibold text-[#111827]">{step.label}</p>
                    <p className="font-mono text-xs text-stone-500 tabular-nums">
                      {step.sub}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#111827]">Reason</h3>
              <p className="mt-1.5 whitespace-pre-wrap rounded-2xl border border-stone-200 bg-white p-3.5 text-sm leading-relaxed text-stone-700">
                {application.reason}
              </p>
            </div>

            {!application.has_proof && (
              <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-[#FAF9F5] px-3.5 py-2.5 text-xs text-stone-600">
                <FileText className="h-4 w-4 text-stone-400" />
                <span>No PDF proof attached.</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {isPending ? (
              <div className="mt-auto space-y-3 border-t border-stone-100 pt-4">
                <div>
                  <label
                    htmlFor="faculty-remark"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Faculty remark (required to reject)
                  </label>
                  <textarea
                    id="faculty-remark"
                    rows={3}
                    maxLength={1000}
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="Add review notes."
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                  />
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => handleDecision("APPROVED")}
                    disabled={Boolean(submittingDecision)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                  >
                    {submittingDecision === "APPROVED" ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Approving...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Approve request
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecision("REJECTED")}
                    disabled={Boolean(submittingDecision)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {submittingDecision === "REJECTED" ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Rejecting...
                      </>
                    ) : (
                      <>
                        <XCircle className="h-4 w-4" />
                        Reject request
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-auto rounded-2xl border border-stone-200 bg-[#FAF9F5] p-4 text-sm">
                <div className="flex items-center gap-2 font-semibold text-[#111827]">
                  <Clock className="h-4 w-4 text-stone-400" />
                  Decision: {application.status}
                </div>
                <p className="mt-1.5 text-stone-700">
                  {application.faculty_remark || "No remark."}
                </p>
                <p className="mt-1 font-mono text-xs text-stone-400">
                  {formatDateTime(application.decided_at)}
                </p>
              </div>
            )}
          </div>

          {application.has_proof && (
            <div className="min-h-[460px] bg-stone-100 p-4 lg:col-span-7">
              <EmbeddedPdfViewer
                applicationId={application.id}
                title={`Proof for ${application.verification_token}`}
                compact
              />
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
