import { AlertCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { eventsApi } from "../api";

const CATEGORY_SUGGESTIONS = [
  "Technical",
  "Workshop",
  "Cultural",
  "Sports",
  "Seminar",
  "Placement",
];

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function EventFormModal({ event, onClose, onSaved }) {
  const isEditing = Boolean(event);

  const [title, setTitle] = useState(event?.title || "");
  const [category, setCategory] = useState(event?.category || "");
  const [venue, setVenue] = useState(event?.venue || "");
  const [eventDate, setEventDate] = useState(event?.event_date || getTodayIso());
  const [capacity, setCapacity] = useState(
    event?.capacity !== undefined ? String(event.capacity) : "30"
  );
  const [description, setDescription] = useState(event?.description || "");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const parsedCapacity = Number(capacity);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 5000) {
      setError("Capacity must be a whole number between 1 and 5000.");
      return;
    }

    const payload = {
      title: title.trim(),
      category: category.trim(),
      venue: venue.trim(),
      event_date: eventDate,
      capacity: parsedCapacity,
      description: description.trim(),
    };

    setSubmitting(true);
    try {
      const saved = isEditing
        ? await eventsApi.update(event.id, payload)
        : await eventsApi.create(payload);
      onSaved(saved, isEditing);
    } catch (err) {
      setError(err.message || "Could not save event.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-stone-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-form-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-100 px-6 py-4">
          <h2 id="event-form-title" className="font-display text-xl font-bold text-[#111827]">
            {isEditing ? "Edit event" : "Publish new event"}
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

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="event-title" className="block text-sm font-medium text-[#111827]">
              Event title
            </label>
            <input
              id="event-title"
              type="text"
              required
              minLength={3}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Cloud Systems Bootcamp"
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="event-category"
                className="block text-sm font-medium text-[#111827]"
              >
                Category
              </label>
              <input
                id="event-category"
                type="text"
                list="campusconnect-categories"
                required
                minLength={2}
                maxLength={80}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Technical"
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
              />
              <datalist id="campusconnect-categories">
                {CATEGORY_SUGGESTIONS.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="event-date" className="block text-sm font-medium text-[#111827]">
                Event date
              </label>
              <input
                id="event-date"
                type="date"
                required
                min={isEditing && event?.event_date < getTodayIso() ? undefined : getTodayIso()}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 font-mono text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="event-venue" className="block text-sm font-medium text-[#111827]">
                Venue
              </label>
              <input
                id="event-venue"
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Auditorium Hall A"
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label
                htmlFor="event-capacity"
                className="block text-sm font-medium text-[#111827]"
              >
                Capacity
              </label>
              <input
                id="event-capacity"
                type="number"
                required
                min={1}
                max={5000}
                step={1}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 font-mono text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
              />
              {isEditing && event?.registered_count > 0 && (
                <p className="mt-1 text-xs text-stone-500">
                  Min: {event.registered_count}
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="event-description"
              className="block text-sm font-medium text-[#111827]"
            >
              Description
            </label>
            <textarea
              id="event-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary for students."
              className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
            >
              {submitting
                ? isEditing
                  ? "Saving..."
                  : "Publishing..."
                : isEditing
                  ? "Save event changes"
                  : "Publish event"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
