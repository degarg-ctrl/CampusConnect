import { motion } from "framer-motion";
import { ExternalLink, Printer, ShieldCheck, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  APP_TYPE_META,
  ApplicationStatusBadge,
  ApplicationTypeBadge,
  formatDateRange,
  formatDateTime,
} from "./ApplicationBadges";

export default function PrintableSlip({ application, onClose }) {
  const verifyPath = `/verify/${encodeURIComponent(application.verification_token)}`;
  const verifyUrl = `${window.location.origin}${verifyPath}`;
  const isMedical = application.app_type === "MEDICAL_LEAVE";

  useEffect(() => {
    document.body.classList.add("printing-slip");
    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("printing-slip");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const slipContent = (
    <div
      className="printable-slip-backdrop fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="printable-slip-title"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="printable-slip-dialog flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Screen-only toolbar */}
        <div className="print-hidden flex items-center justify-between gap-3 border-b border-stone-100 bg-[#FAF9F5] px-6 py-3.5">
          <h2 id="printable-slip-title" className="font-display text-base font-bold text-[#111827]">
            Verification slip
          </h2>
          <div className="flex items-center gap-2">
            <Link
              to={verifyPath}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open verify page
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print slip
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
              aria-label="Close slip"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Single-page printable sheet */}
        <div className="printable-slip-scroll overflow-y-auto p-6">
          <div className="printable-slip-sheet rounded-2xl border border-stone-300 bg-white p-6">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#065F46] font-display text-sm font-bold text-white">
                  CC
                </div>
                <div>
                  <p className="font-display text-xl font-bold tracking-tight text-[#111827]">
                    CampusConnect
                  </p>
                  <p className="text-xs text-stone-500">
                    Attendance exemption verification slip
                  </p>
                </div>
              </div>
              <ApplicationStatusBadge status={application.status} />
            </div>

            <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-12">
              <div className="space-y-4 sm:col-span-7">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ApplicationTypeBadge appType={application.app_type} />
                  <span className="font-mono text-xs text-stone-600 tabular-nums">
                    ID #{application.id}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 text-sm">
                  <div>
                    <dt className="text-xs text-stone-500">Student</dt>
                    <dd className="mt-0.5 font-semibold text-[#111827]">
                      {application.student_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-500">Roll no.</dt>
                    <dd className="mt-0.5 font-mono text-xs font-semibold text-[#111827]">
                      {application.student_roll_no}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-500">Department</dt>
                    <dd className="mt-0.5 text-sm text-stone-800">
                      {application.student_department}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-stone-500">Type</dt>
                    <dd className="mt-0.5 text-sm text-stone-800">
                      {APP_TYPE_META[application.app_type]?.label || application.app_type}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-stone-500">Dates</dt>
                    <dd className="mt-0.5 font-mono text-xs font-semibold text-[#111827] tabular-nums">
                      {formatDateRange(application.start_date, application.end_date)}
                    </dd>
                  </div>
                  {application.event_title && (
                    <div className="col-span-2">
                      <dt className="text-xs text-stone-500">Event</dt>
                      <dd className="mt-0.5 text-sm text-stone-800">
                        {application.event_title}
                      </dd>
                    </div>
                  )}
                  <div className="col-span-2">
                    <dt className="text-xs text-stone-500">Advisor</dt>
                    <dd className="mt-0.5 text-sm text-stone-800">
                      {application.reviewer_name}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-xl border border-stone-200 bg-[#FAF9F5] p-3 text-xs leading-relaxed text-stone-600">
                  {isMedical ? (
                    <p>
                      <strong className="text-[#111827]">Private:</strong> Medical
                      reason and certificate PDF are hidden from printed copies and
                      public QR scans.
                    </p>
                  ) : (
                    <p>{application.reason}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-[#FAF9F5] p-4 text-center sm:col-span-5">
                <div className="rounded-xl border border-stone-200 bg-white p-3">
                  <QRCodeSVG
                    value={verifyUrl}
                    size={156}
                    level="M"
                    includeMargin={false}
                    bgColor="#ffffff"
                    fgColor="#111827"
                  />
                </div>
                <p className="mt-3 text-xs text-stone-500">Verification code</p>
                <p className="mt-0.5 font-mono text-lg font-bold tracking-wider text-[#111827]">
                  {application.verification_token}
                </p>
                <p className="mt-1.5 break-all font-mono text-xs text-stone-500">
                  {verifyUrl}
                </p>
                <div className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#065F46]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Scan for live status
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-stone-200 pt-4 text-xs text-stone-500">
              <div className="font-mono tabular-nums">
                <p>Submitted: {formatDateTime(application.created_at)}</p>
                {application.decided_at && (
                  <p>Decided: {formatDateTime(application.decided_at)}</p>
                )}
              </div>
              <p className="text-stone-600">CampusConnect · Built by Devansh Garg</p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );

  return createPortal(slipContent, document.body);
}
