import { AlertCircle, Loader2, RefreshCw, Users, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { eventsApi } from "../api";

function formatTimestamp(isoString) {
  if (!isoString) return "None";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function ParticipantsModal({ event, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchParticipants = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await eventsApi.participants(event.id);
      setData(result);
    } catch (err) {
      setError(err.message || "Could not load participant roster.");
    } finally {
      setLoading(false);
    }
  }, [event.id]);

  useEffect(() => {
    fetchParticipants();
  }, [fetchParticipants]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-stone-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="participants-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-stone-100 px-6 py-4">
          <div>
            <h2 id="participants-title" className="font-display text-xl font-bold text-[#111827]">
              Participant roster
            </h2>
            <p className="mt-0.5 text-sm text-stone-600 tabular-nums">
              {event.title}:{" "}
              <strong className="font-semibold text-[#111827]">
                {data
                  ? `${data.registered_count} / ${data.capacity}`
                  : `${event.registered_count} / ${event.capacity}`}
              </strong>{" "}
              filled
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchParticipants}
              disabled={loading}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-50"
              aria-label="Refresh participants"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-stone-500">
              <Loader2 className="h-6 w-6 animate-spin text-[#059669]" />
              <p className="mt-2 text-sm">Loading roster...</p>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center"
            >
              <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
              <p className="mt-2 text-sm font-medium text-rose-800">{error}</p>
              <button
                type="button"
                onClick={fetchParticipants}
                className="mt-3 rounded-xl bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Try again
              </button>
            </div>
          ) : data && data.participants.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-[#FAF9F5] py-12 text-center">
              <Users className="mx-auto h-7 w-7 text-stone-300" />
              <p className="mt-2 text-sm font-semibold text-[#111827]">
                No students registered yet
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-left text-sm">
                <thead className="bg-[#FAF9F5] text-xs font-semibold text-stone-600">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Roll no.</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Semester</th>
                    <th className="px-4 py-3">Faculty advisor</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Registered</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {data?.participants.map((student) => (
                    <tr key={student.registration_id} className="hover:bg-stone-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-[#111827]">
                        {student.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-stone-700">
                        {student.roll_or_emp_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                        {student.department}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                        {student.semester_or_year || "Not set"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                        {student.advisor_name || "Unassigned"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-stone-600">
                        {student.email}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-stone-500 tabular-nums">
                        {formatTimestamp(student.registered_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-stone-100 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Close roster
          </button>
        </div>
      </div>
    </div>
  );
}
