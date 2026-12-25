import { AlertCircle, Download, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { applicationsApi } from "../api";

export function useAuthenticatedPdf(applicationId, enabled) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [filename, setFilename] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const activeUrlRef = useRef(null);
  const requestIdRef = useRef(0);

  const replaceUrl = useCallback((nextUrl) => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
    }
    activeUrlRef.current = nextUrl;
    setBlobUrl(nextUrl);
  }, []);

  const load = useCallback(async () => {
    if (!enabled || !applicationId) return;
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError("");
    try {
      const result = await applicationsApi.fetchProofBlob(applicationId);
      if (reqId !== requestIdRef.current) return;
      const nextUrl = URL.createObjectURL(result.blob);
      setFilename(result.filename);
      replaceUrl(nextUrl);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err.message || "Could not load PDF proof.");
      replaceUrl(null);
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, [applicationId, enabled, replaceUrl]);

  useEffect(() => {
    if (!enabled || !applicationId) {
      requestIdRef.current += 1;
      replaceUrl(null);
      setError("");
      setLoading(false);
      return undefined;
    }
    load();
    return () => {
      requestIdRef.current += 1;
    };
  }, [applicationId, enabled, load, replaceUrl]);

  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  return { blobUrl, filename, loading, error, reload: load };
}

export function EmbeddedPdfViewer({ applicationId, title = "PDF proof", compact = false }) {
  const { blobUrl, filename, loading, error, reload } = useAuthenticatedPdf(
    applicationId,
    Boolean(applicationId)
  );

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-stone-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2.5">
        <span className="truncate font-mono text-xs font-semibold text-[#111827]">
          {filename || title}
        </span>
        <div className="flex items-center gap-1.5">
          {blobUrl && (
            <>
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open
              </a>
              <a
                href={blobUrl}
                download={filename || "proof.pdf"}
                className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#047857]"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </a>
            </>
          )}
        </div>
      </div>

      <div className={`relative flex-1 ${compact ? "min-h-[340px]" : "min-h-[62vh]"}`}>
        {loading ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-stone-500">
            <Loader2 className="h-6 w-6 animate-spin text-[#059669]" />
            <p className="mt-2 text-sm">Loading PDF proof...</p>
          </div>
        ) : error ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center p-6 text-center">
            <AlertCircle className="h-7 w-7 text-rose-600" />
            <p className="mt-2 text-sm font-semibold text-rose-800">{error}</p>
            <button
              type="button"
              onClick={reload}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        ) : blobUrl ? (
          <iframe
            src={blobUrl}
            title={title}
            className="h-full min-h-[340px] w-full border-0 bg-white"
          />
        ) : null}
      </div>
    </div>
  );
}

export default function PdfPreviewModal({ application, onClose }) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-stone-100 px-6 py-4">
          <div>
            <h2
              id="pdf-modal-title"
              className="font-display text-lg font-bold text-[#111827]"
            >
              Proof PDF ({application.verification_token})
            </h2>
            <p className="text-xs text-stone-500">
              Restricted to the student and assigned faculty advisor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close PDF preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden p-4">
          <EmbeddedPdfViewer
            applicationId={application.id}
            title={`Proof for ${application.verification_token}`}
          />
        </div>
      </div>
    </div>
  );
}
