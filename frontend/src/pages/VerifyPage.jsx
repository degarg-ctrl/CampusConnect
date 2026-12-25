import { motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  LogIn,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { applicationsApi, verifyApi } from "../api";
import {
  APP_TYPE_META,
  ApplicationStatusBadge,
  ApplicationTypeBadge,
  formatDateRange,
  formatDateTime,
} from "../components/ApplicationBadges";
import { RoleBadge } from "../components/Navbar";
import { EmbeddedPdfViewer } from "../components/PdfPreviewModal";
import { useAuth } from "../context/AuthContext";

const STATUS_SEAL_STYLE = {
  APPROVED: {
    ring: "border-emerald-200 bg-emerald-50 text-[#065F46]",
    dot: "bg-[#059669]",
    label: "Approved",
  },
  REJECTED: {
    ring: "border-rose-200 bg-rose-50 text-rose-800",
    dot: "bg-rose-600",
    label: "Rejected",
  },
  PENDING: {
    ring: "border-orange-200 bg-orange-50 text-orange-900",
    dot: "bg-[#EA580C]",
    label: "Pending",
  },
};

export default function VerifyPage() {
  const { token } = useParams();
  const { user, loading: authLoading } = useAuth();

  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(null);

  const [remark, setRemark] = useState("");
  const [actionError, setActionError] = useState("");
  const [submittingDecision, setSubmittingDecision] = useState(null);

  const fetchVerification = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    setErrorStatus(null);
    try {
      const data = await verifyApi.getByToken(token);
      setRecord(data);
      if (data.access_tier === "FACULTY") {
        setRemark(data.faculty_remark || "");
      }
    } catch (err) {
      setRecord(null);
      setError(err.message || "Could not verify this code.");
      setErrorStatus(err.status || null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (authLoading) return;
    fetchVerification();
  }, [authLoading, user?.id, fetchVerification]);

  async function handleDecision(decision) {
    if (!record || record.access_tier !== "FACULTY") return;
    setActionError("");

    const trimmed = remark.trim();
    if (decision === "REJECTED" && !trimmed) {
      setActionError("Add a remark before rejecting this request.");
      return;
    }

    setSubmittingDecision(decision);
    try {
      await applicationsApi.decide(record.application_id, {
        decision,
        remark: trimmed,
      });
      toast.success(`${record.verification_token} marked ${decision}`);
      await fetchVerification();
    } catch (err) {
      setActionError(err.message || "Could not save decision.");
    } finally {
      setSubmittingDecision(null);
    }
  }

  const isFacultyUnlocked = record?.access_tier === "FACULTY" && record?.can_review;
  const loginNextPath = `/verify/${encodeURIComponent(token || "")}`;
  const currentUrl = `${window.location.origin}${loginNextPath}`;
  const seal = STATUS_SEAL_STYLE[record?.status] || STATUS_SEAL_STYLE.PENDING;

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F5]">
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to={user ? "/" : "/login"} className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#065F46] font-display text-sm font-bold text-white">
              CC
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#111827]">
              CampusConnect
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <div className="hidden items-center gap-2 sm:flex">
                  <span className="text-sm font-medium text-stone-700">{user.name}</span>
                  <RoleBadge role={user.role} />
                </div>
                <Link
                  to={user.role === "FACULTY" ? "/faculty-queue" : "/"}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-sm font-medium text-[#111827] hover:bg-stone-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Open portal
                </Link>
              </>
            ) : (
              <Link
                to={`/login?next=${encodeURIComponent(loginNextPath)}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
              >
                <LogIn className="h-4 w-4" />
                Sign in as faculty
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {loading || authLoading ? (
          <div className="mx-auto max-w-3xl animate-pulse space-y-5 rounded-3xl border border-stone-200 bg-white p-8">
            <div className="h-7 w-40 rounded-full bg-stone-200" />
            <div className="h-10 w-64 rounded bg-stone-200" />
            <div className="grid grid-cols-2 gap-4 pt-4 sm:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-stone-100" />
              ))}
            </div>
          </div>
        ) : error ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="mx-auto max-w-lg rounded-3xl border border-rose-200 bg-white p-10 text-center"
          >
            <AlertCircle className="mx-auto h-7 w-7 text-rose-600" />
            <h1 className="mt-4 font-display text-2xl font-bold text-[#111827]">
              {errorStatus === 404 ? "Pass not found" : "Verification failed"}
            </h1>
            <p className="mt-2 inline-block rounded-lg bg-stone-100 px-3 py-1 font-mono text-xs text-stone-700">
              {token}
            </p>
            <p className="mt-2 text-sm text-stone-600">{error}</p>
            <div className="mt-6 flex justify-center gap-2.5">
              <button
                type="button"
                onClick={fetchVerification}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
              <Link
                to={user ? "/" : "/login"}
                className="inline-flex items-center rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
              >
                {user ? "Open overview" : "Sign in"}
              </Link>
            </div>
          </motion.div>
        ) : record ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            {/* Digital Verification Pass */}
            <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 bg-[#065F46] px-6 py-6 text-white sm:px-8">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-100">
                    <ShieldCheck className="h-4 w-4" />
                    Verified CampusConnect slip
                  </div>
                  <h1 className="mt-2 font-mono text-3xl font-bold tracking-wider sm:text-4xl">
                    {record.verification_token}
                  </h1>
                </div>

                <div
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${seal.ring}`}
                >
                  <span className={`h-2 w-2 rounded-full ${seal.dot}`} />
                  {seal.label}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 p-6 sm:p-8 md:grid-cols-12">
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:col-span-8">
                  <div className="rounded-2xl bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-stone-500">Application ID</dt>
                    <dd className="mt-1 font-mono text-base font-bold text-[#111827] tabular-nums">
                      #{record.application_id}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-stone-500">Request type</dt>
                    <dd className="mt-1.5">
                      <ApplicationTypeBadge appType={record.app_type} />
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-stone-500">Student</dt>
                    <dd className="mt-1 text-base font-semibold text-[#111827]">
                      {record.student_name}
                    </dd>
                    <dd className="mt-0.5 font-mono text-xs text-stone-500">
                      {record.student_roll_no}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-stone-500">Date range</dt>
                    <dd className="mt-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-[#111827] tabular-nums">
                      <CalendarDays className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                      {formatDateRange(record.start_date, record.end_date)}
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-stone-500">Live status</dt>
                    <dd className="mt-1.5">
                      <ApplicationStatusBadge status={record.status} />
                    </dd>
                  </div>
                  <div className="rounded-2xl bg-[#FAF9F5] p-4">
                    <dt className="text-xs text-stone-500">Assigned advisor</dt>
                    <dd className="mt-1 text-sm font-semibold text-[#111827]">
                      {record.reviewer_name}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col items-center justify-center rounded-2xl border border-stone-200 bg-[#FAF9F5] p-5 text-center md:col-span-4">
                  <div className="rounded-xl border border-stone-200 bg-white p-3">
                    <QRCodeSVG
                      value={currentUrl}
                      size={132}
                      level="M"
                      bgColor="#ffffff"
                      fgColor="#111827"
                    />
                  </div>
                  <p className="mt-3 font-mono text-xs font-semibold text-[#111827]">
                    {record.verification_token}
                  </p>
                </div>
              </div>
            </section>

            {/* Privacy Shield vs Faculty Controls */}
            {!isFacultyUnlocked ? (
              <section className="rounded-3xl border border-dashed border-stone-300 bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-600">
                      <Lock className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#111827]">
                        Private details are hidden
                      </h2>
                      <p className="mt-1 max-w-xl text-sm text-stone-600">
                        Medical reasons, overlaps, and PDF certificates unlock only for{" "}
                        {record.reviewer_name}.
                      </p>
                    </div>
                  </div>

                  {!user && (
                    <Link
                      to={`/login?next=${encodeURIComponent(loginNextPath)}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857]"
                    >
                      <LogIn className="h-4 w-4" />
                      Sign in as faculty
                    </Link>
                  )}
                </div>
              </section>
            ) : (
              <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div
                  className={`space-y-4 rounded-3xl border border-stone-200 bg-white p-6 ${
                    record.has_proof ? "lg:col-span-5" : "lg:col-span-12"
                  }`}
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#111827]">
                      Faculty review
                    </h2>
                    <p className="text-xs text-stone-500">
                      {record.student_department}
                      {record.event_title ? ` · ${record.event_title}` : ""} ·{" "}
                      <span className="font-mono">
                        {formatDateTime(record.created_at)}
                      </span>
                    </p>
                  </div>

                  {record.has_conflict_warning && (
                    <div
                      role="status"
                      className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-xs text-orange-950"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]" />
                        <div>
                          <p className="font-semibold">Date overlap warning</p>
                          <p className="mt-0.5 text-orange-900">
                            {record.conflict_warning_message ||
                              "Overlaps another active request."}
                          </p>
                          {record.conflicting_applications?.length > 0 && (
                            <ul className="mt-2 space-y-1 border-t border-orange-200 pt-2 font-mono">
                              {record.conflicting_applications.map((item) => (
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
                    <h3 className="text-sm font-semibold text-[#111827]">Reason</h3>
                    <p className="mt-1.5 whitespace-pre-wrap rounded-2xl border border-stone-200 bg-[#FAF9F5] p-3.5 text-sm text-stone-800">
                      {record.reason}
                    </p>
                  </div>

                  {!record.has_proof && (
                    <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-[#FAF9F5] px-3.5 py-2.5 text-xs text-stone-600">
                      <FileText className="h-4 w-4 text-stone-400" />
                      <span>No PDF proof attached.</span>
                    </div>
                  )}

                  {actionError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{actionError}</span>
                    </div>
                  )}

                  {record.status === "PENDING" ? (
                    <div className="space-y-3 border-t border-stone-100 pt-4">
                      <div>
                        <label
                          htmlFor="verify-remark"
                          className="block text-sm font-medium text-[#111827]"
                        >
                          Faculty remark (required to reject)
                        </label>
                        <textarea
                          id="verify-remark"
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
                    <div className="rounded-2xl border border-stone-200 bg-[#FAF9F5] p-4 text-sm">
                      <p className="font-semibold text-[#111827]">
                        Decision: {record.status}
                      </p>
                      <p className="mt-1 text-stone-700">
                        {record.faculty_remark || "No remark."}
                      </p>
                      <p className="mt-1 font-mono text-xs text-stone-400">
                        {formatDateTime(record.decided_at)}
                      </p>
                    </div>
                  )}
                </div>

                {record.has_proof && (
                  <div className="min-h-[460px] lg:col-span-7">
                    <EmbeddedPdfViewer
                      applicationId={record.application_id}
                      title={`Proof for ${record.verification_token}`}
                      compact
                    />
                  </div>
                )}
              </section>
            )}
          </motion.div>
        ) : null}
      </main>

      <footer className="border-t border-stone-200/80 bg-white/70">
        <div className="mx-auto max-w-5xl px-4 py-4 text-sm text-stone-500 sm:px-6">
          CampusConnect · Built by Devansh Garg
        </div>
      </footer>
    </div>
  );
}
