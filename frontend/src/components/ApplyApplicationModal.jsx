import { motion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Briefcase,
  FileCheck2,
  FileUp,
  HeartPulse,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { applicationsApi, eventsApi } from "../api";
import { APP_TYPE_META } from "./ApplicationBadges";

const MAX_PDF_BYTES = 5 * 1024 * 1024;

const TYPE_ICONS = {
  STANDARD_OD: Award,
  PRESENT_OD: Briefcase,
  MEDICAL_LEAVE: HeartPulse,
};

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function ApplyApplicationModal({ onClose, onSubmitted }) {
  const [appType, setAppType] = useState("STANDARD_OD");
  const [eventId, setEventId] = useState("");
  const [startDate, setStartDate] = useState(getTodayIso());
  const [endDate, setEndDate] = useState(getTodayIso());
  const [reason, setReason] = useState("");
  const [proofFile, setProofFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const [events, setEvents] = useState([]);
  const [existingApps, setExistingApps] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState("");

  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    async function loadFormContext() {
      setEventsLoading(true);
      setEventsError("");
      try {
        const [eventList, myApps] = await Promise.all([
          eventsApi.list(),
          applicationsApi.myApplications().catch(() => []),
        ]);
        if (active) {
          setEvents(eventList);
          setExistingApps(myApps);
        }
      } catch (err) {
        if (active) setEventsError(err.message || "Could not load events.");
      } finally {
        if (active) setEventsLoading(false);
      }
    }
    loadFormContext();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const registeredEvents = events.filter((ev) => ev.is_registered);
  const selectableEvents = appType === "STANDARD_OD" ? registeredEvents : events;

  const isPdfRequired =
    appType === "MEDICAL_LEAVE" || (appType === "STANDARD_OD" && !eventId);

  const liveOverlaps = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) return [];
    return existingApps.filter(
      (item) =>
        (item.status === "PENDING" || item.status === "APPROVED") &&
        item.start_date <= endDate &&
        item.end_date >= startDate
    );
  }, [existingApps, startDate, endDate]);

  function handleTypeChange(nextType) {
    setAppType(nextType);
    setError("");
    if (nextType === "MEDICAL_LEAVE") {
      setEventId("");
    } else if (nextType === "STANDARD_OD" && eventId) {
      const stillRegistered = registeredEvents.some((ev) => String(ev.id) === eventId);
      if (!stillRegistered) setEventId("");
    }
  }

  function handleEventChange(nextEventId) {
    setEventId(nextEventId);
    if (nextEventId) {
      const chosen = events.find((ev) => String(ev.id) === nextEventId);
      if (chosen?.event_date) {
        setStartDate(chosen.event_date);
        setEndDate(chosen.event_date);
      }
    }
  }

  function validateAndAssignFile(file) {
    setFileError("");
    setError("");
    if (!file) {
      setProofFile(null);
      return;
    }
    const isPdfExt = file.name.toLowerCase().endsWith(".pdf");
    const isPdfMime = file.type === "application/pdf";
    if (!isPdfExt || !isPdfMime) {
      setProofFile(null);
      setFileError("Upload a valid PDF file (.pdf).");
      return;
    }
    if (file.size === 0) {
      setProofFile(null);
      setFileError("Selected PDF is empty.");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setProofFile(null);
      setFileError("PDF must be 5 MB or smaller.");
      return;
    }
    setProofFile(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) validateAndAssignFile(dropped);
  }

  function clearFile() {
    setProofFile(null);
    setFileError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (startDate > endDate) {
      setError("Start date cannot be after end date.");
      return;
    }
    if (reason.trim().length < 5) {
      setError("Reason must be at least 5 characters.");
      return;
    }
    if (isPdfRequired && !proofFile) {
      setError(
        appType === "MEDICAL_LEAVE"
          ? "Attach a medical certificate PDF."
          : "Attach a proof PDF or select a registered event."
      );
      return;
    }

    const formData = new FormData();
    formData.append("app_type", appType);
    formData.append("start_date", startDate);
    formData.append("end_date", endDate);
    formData.append("reason", reason.trim());
    if (eventId && appType !== "MEDICAL_LEAVE") {
      formData.append("event_id", eventId);
    }
    if (proofFile) {
      formData.append("proof_pdf", proofFile);
    }

    setSubmitting(true);
    try {
      const created = await applicationsApi.submit(formData);
      onSubmitted(created);
    } catch (err) {
      setError(err.message || "Could not submit application.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-stone-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-100 px-6 py-4">
          <h2
            id="apply-modal-title"
            className="font-display text-xl font-bold text-[#111827]"
          >
            Submit leave application
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Type selector */}
          <div>
            <span className="block text-sm font-medium text-[#111827]">
              Request type
            </span>
            <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {Object.entries(APP_TYPE_META).map(([key, meta]) => {
                const Icon = TYPE_ICONS[key] || Award;
                const active = appType === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleTypeChange(key)}
                    className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-all ${
                      active
                        ? "border-[#059669] bg-emerald-50/70 ring-2 ring-emerald-500/20"
                        : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        active
                          ? "bg-[#059669] text-white"
                          : "bg-stone-100 text-stone-500"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <p className="mt-2.5 text-sm font-semibold text-[#111827]">
                      {meta.label}
                    </p>
                    <p className="mt-1 text-xs leading-snug text-stone-600">
                      {meta.ruleHint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional linked campus event */}
          {appType !== "MEDICAL_LEAVE" && (
            <div>
              <label
                htmlFor="app-event"
                className="block text-sm font-medium text-[#111827]"
              >
                Campus event (optional)
              </label>
              {eventsLoading ? (
                <div className="mt-1.5 flex items-center gap-2 text-xs text-stone-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#059669]" />
                  Loading events...
                </div>
              ) : eventsError ? (
                <p className="mt-1 text-xs text-rose-600">{eventsError}</p>
              ) : (
                <>
                  <select
                    id="app-event"
                    value={eventId}
                    onChange={(e) => handleEventChange(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                  >
                    <option value="">
                      {appType === "STANDARD_OD"
                        ? "External event (PDF required)"
                        : "No linked event"}
                    </option>
                    {selectableEvents.map((ev) => (
                      <option key={ev.id} value={String(ev.id)}>
                        {ev.title} ({ev.event_date})
                      </option>
                    ))}
                  </select>
                  {appType === "STANDARD_OD" && registeredEvents.length === 0 && (
                    <p className="mt-1.5 text-xs text-stone-500">
                      No registered events.{" "}
                      <Link
                        to="/events"
                        onClick={onClose}
                        className="font-semibold text-[#059669] hover:underline"
                      >
                        Reserve a seat
                      </Link>{" "}
                      or attach a proof PDF.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Date range + live overlap warning */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="app-start-date"
                  className="block text-sm font-medium text-[#111827]"
                >
                  Start date
                </label>
                <input
                  id="app-start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 font-mono text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                />
              </div>
              <div>
                <label
                  htmlFor="app-end-date"
                  className="block text-sm font-medium text-[#111827]"
                >
                  End date
                </label>
                <input
                  id="app-end-date"
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 font-mono text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                />
              </div>
            </div>

            {liveOverlaps.length > 0 && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-2xl border border-orange-200 bg-orange-50 p-3.5 text-sm text-orange-950"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]" />
                <div>
                  <p className="font-semibold">
                    Overlaps with {liveOverlaps.length} active{" "}
                    {liveOverlaps.length === 1 ? "request" : "requests"}
                  </p>
                  <ul className="mt-1 space-y-0.5 font-mono text-xs text-orange-900">
                    {liveOverlaps.map((item) => (
                      <li key={item.id}>
                        {item.verification_token}:{" "}
                        {APP_TYPE_META[item.app_type]?.label || item.app_type},{" "}
                        {item.start_date} to {item.end_date} ({item.status})
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* Reason */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="app-reason"
                className="block text-sm font-medium text-[#111827]"
              >
                Reason
              </label>
              <span className="font-mono text-xs text-stone-400 tabular-nums">
                {reason.trim().length} / 1500
              </span>
            </div>
            <textarea
              id="app-reason"
              rows={3}
              required
              minLength={5}
              maxLength={1500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why you need this exemption."
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
            />
          </div>

          {/* Drag-and-drop PDF Upload */}
          <div>
            <label className="block text-sm font-medium text-[#111827]">
              Proof PDF{" "}
              <span className={isPdfRequired ? "text-[#EA580C]" : "font-normal text-stone-500"}>
                {isPdfRequired ? "(required)" : "(optional)"}
              </span>
            </label>

            <input
              ref={fileInputRef}
              id="app-proof"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => validateAndAssignFile(e.target.files?.[0] || null)}
              className="sr-only"
            />

            {proofFile ? (
              <div className="mt-1.5 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#059669] text-white">
                    <FileCheck2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#111827]">
                      {proofFile.name}
                    </p>
                    <p className="font-mono text-xs text-[#065F46] tabular-nums">
                      {(proofFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearFile}
                  aria-label="Remove selected PDF"
                  className="rounded-lg p-1.5 text-stone-500 hover:bg-white hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`mt-1.5 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-all ${
                  isDragging
                    ? "border-[#059669] bg-emerald-50"
                    : fileError
                      ? "border-rose-300 bg-rose-50/40"
                      : "border-stone-300 bg-[#FAF9F5] hover:border-[#059669] hover:bg-emerald-50/30"
                }`}
              >
                <FileUp className="h-5 w-5 text-stone-500" />
                <p className="mt-2 text-sm font-medium text-[#111827]">
                  Drop a PDF here, or{" "}
                  <span className="text-[#059669] underline underline-offset-2">
                    choose a file
                  </span>
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  Max 5 MB. Private to you and your advisor.
                </p>
              </button>
            )}

            {fileError && (
              <p
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-700"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {fileError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Submit leave application"
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
