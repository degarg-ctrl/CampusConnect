import {
  AlertCircle,
  Ban,
  CalendarDays,
  Edit3,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { eventsApi } from "../api";
import { StatusDotPill } from "../components/ApplicationBadges";
import EventFormModal from "../components/EventFormModal";
import PageTransition from "../components/PageTransition";
import ParticipantsModal from "../components/ParticipantsModal";
import { useAuth } from "../context/AuthContext";

function formatEventDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const parsed = new Date(y, m - 1, d);
  return parsed.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function EventRowSkeleton() {
  return (
    <div className="animate-pulse rounded-2xl border border-stone-200 bg-white p-6">
      <div className="h-5 w-24 rounded-full bg-stone-200" />
      <div className="mt-3 h-6 w-2/3 rounded bg-stone-200" />
      <div className="mt-2 h-4 w-full rounded bg-stone-100" />
      <div className="mt-5 h-2 w-full rounded-full bg-stone-100" />
    </div>
  );
}

export default function EventsPage() {
  const { user } = useAuth();
  const isStudent = user.role === "STUDENT";
  const isOrganizer = user.role === "ORGANIZER";

  const [events, setEvents] = useState([]);
  const [availableCategories, setAvailableCategories] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [includeCancelled, setIncludeCancelled] = useState(isOrganizer);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [busyEventId, setBusyEventId] = useState(null);
  const [confirmCancelEventId, setConfirmCancelEventId] = useState(null);

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [participantsEvent, setParticipantsEvent] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCategories = useCallback(async () => {
    try {
      const allVisible = await eventsApi.list({
        includeCancelled: isOrganizer && includeCancelled,
      });
      const unique = Array.from(
        new Set(allVisible.map((ev) => ev.category).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b));
      setAvailableCategories(unique);
    } catch {
      // Main fetch reports errors visibly.
    }
  }, [isOrganizer, includeCancelled]);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await eventsApi.list({
        search: appliedSearch,
        category: categoryFilter,
        includeCancelled: isOrganizer && includeCancelled,
      });
      setEvents(data);
      if (!appliedSearch && !categoryFilter) {
        const unique = Array.from(
          new Set(data.map((ev) => ev.category).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b));
        setAvailableCategories(unique);
      }
    } catch (err) {
      setError(err.message || "Could not load campus events.");
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, categoryFilter, isOrganizer, includeCancelled]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    if (appliedSearch || categoryFilter) {
      loadCategories();
    }
  }, [appliedSearch, categoryFilter, loadCategories]);

  function clearFilters() {
    setSearchInput("");
    setAppliedSearch("");
    setCategoryFilter("");
  }

  async function handleRegister(event) {
    setBusyEventId(event.id);
    try {
      const res = await eventsApi.register(event.id);
      toast.success(res.message);
      await fetchEvents();
    } catch (err) {
      toast.error(err.message || "Registration failed.");
      await fetchEvents();
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleUnregister(event) {
    setBusyEventId(event.id);
    try {
      const res = await eventsApi.unregister(event.id);
      toast.success(res.message);
      await fetchEvents();
    } catch (err) {
      toast.error(err.message || "Could not cancel seat.");
      await fetchEvents();
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleToggleStatus(event, nextStatus) {
    setBusyEventId(event.id);
    try {
      await eventsApi.update(event.id, { status: nextStatus });
      setConfirmCancelEventId(null);
      toast.success(
        nextStatus === "CANCELLED"
          ? `Cancelled "${event.title}".`
          : `Republished "${event.title}".`
      );
      await fetchEvents();
    } catch (err) {
      toast.error(err.message || "Could not update event.");
    } finally {
      setBusyEventId(null);
    }
  }

  async function handleEventSaved(savedEvent, wasEditing) {
    setShowFormModal(false);
    setEditingEvent(null);
    toast.success(
      wasEditing ? `Saved "${savedEvent.title}".` : `Published "${savedEvent.title}".`
    );
    await Promise.all([fetchEvents(), loadCategories()]);
  }

  const hasActiveFilters = Boolean(appliedSearch || categoryFilter);

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-[#111827] sm:text-5xl">
            {isOrganizer ? "Manage events" : "Campus events"}
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            {isOrganizer
              ? "Publish events, set seat limits, and inspect student rosters."
              : "Browse upcoming events and track live seat counts."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchEvents}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>

          {isOrganizer && (
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                setShowFormModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857]"
            >
              <Plus className="h-4 w-4" />
              Publish new event
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="mt-7 flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search events or venues"
            aria-label="Search events"
            className="w-full rounded-xl border border-stone-200 bg-white py-2 pl-9 pr-3 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#059669] focus:outline-none sm:w-48"
        >
          <option value="">All categories</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        {isOrganizer && (
          <label className="inline-flex cursor-pointer select-none items-center gap-2 whitespace-nowrap px-1 text-sm text-stone-700">
            <input
              type="checkbox"
              checked={includeCancelled}
              onChange={(e) => setIncludeCancelled(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-[#059669] focus:ring-[#059669]"
            />
            Show cancelled
          </label>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center justify-center gap-1 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
            Clear filters
          </button>
        )}
      </div>

      {/* Content */}
      <div className="mt-6">
        {loading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <EventRowSkeleton />
            <EventRowSkeleton />
            <EventRowSkeleton />
            <EventRowSkeleton />
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white p-10 text-center"
          >
            <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
            <p className="mt-3 text-sm font-semibold text-[#111827]">{error}</p>
            <button
              type="button"
              onClick={fetchEvents}
              className="mt-4 rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
            >
              Try again
            </button>
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
            <CalendarDays className="mx-auto h-6 w-6 text-stone-300" />
            <h2 className="mt-3 font-display text-xl font-bold text-[#111827]">
              {hasActiveFilters ? "No matching events" : "No events yet"}
            </h2>
            <div className="mt-4 flex justify-center gap-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Clear filters
                </button>
              )}
              {isOrganizer && !hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setShowFormModal(true);
                  }}
                  className="rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white hover:bg-[#047857]"
                >
                  Publish new event
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {events.map((ev) => {
              const fillPercent = Math.min(
                100,
                ev.capacity > 0
                  ? Math.round((ev.registered_count / ev.capacity) * 100)
                  : 0
              );
              const isCancelled = ev.status === "CANCELLED";
              const isBusy = busyEventId === ev.id;
              const isConfirmingCancel = confirmCancelEventId === ev.id;

              let barColor = "bg-[#059669]";
              if (ev.is_full) barColor = "bg-rose-600";
              else if (fillPercent >= 75) barColor = "bg-[#EA580C]";

              return (
                <article
                  key={ev.id}
                  className={`flex flex-col justify-between gap-5 rounded-3xl border border-stone-200 bg-white p-6 transition-colors hover:border-stone-300 md:flex-row md:items-center ${
                    isCancelled ? "opacity-75" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                        {ev.category}
                      </span>
                      {ev.is_registered && (
                        <StatusDotPill tone="emerald" label="Registered" />
                      )}
                      {isCancelled ? (
                        <StatusDotPill tone="slate" label="Cancelled" />
                      ) : ev.is_past ? (
                        <StatusDotPill tone="slate" label="Past" />
                      ) : ev.is_full ? (
                        <StatusDotPill tone="coral" label="Full" />
                      ) : (
                        <StatusDotPill tone="emerald" label="Open" />
                      )}
                    </div>

                    <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-[#111827]">
                      {ev.title}
                    </h2>
                    {ev.description && (
                      <p className="mt-1.5 line-clamp-2 max-w-2xl text-sm text-stone-600">
                        {ev.description}
                      </p>
                    )}

                    <dl className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-stone-600">
                      <div className="flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5 text-stone-400" />
                        <dd className="font-mono tabular-nums">
                          {formatEventDate(ev.event_date)}
                        </dd>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-stone-400" />
                        <dd>{ev.venue}</dd>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-stone-400" />
                        <dd>
                          {ev.organizer_name}
                          {ev.organizer_organization
                            ? ` (${ev.organizer_organization})`
                            : ""}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Right seat gauge + role actions */}
                  <div className="flex w-full shrink-0 flex-col gap-3 border-t border-stone-100 pt-4 md:w-64 md:border-l md:border-t-0 md:pl-6 md:pt-0">
                    <div>
                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="font-semibold text-[#111827]">
                          {ev.registered_count} / {ev.capacity} filled
                        </span>
                        <span className="font-mono text-stone-500">
                          {ev.is_full ? "0 left" : `${ev.spots_remaining} left`}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                          style={{ width: `${fillPercent}%` }}
                        />
                      </div>
                    </div>

                    {isStudent &&
                      (ev.is_registered ? (
                        <button
                          type="button"
                          onClick={() => handleUnregister(ev)}
                          disabled={isBusy || ev.is_past}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isBusy ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Cancelling...
                            </>
                          ) : ev.is_past ? (
                            "Event ended"
                          ) : (
                            "Cancel seat"
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRegister(ev)}
                          disabled={isBusy || ev.is_full || ev.is_past || isCancelled}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400"
                        >
                          {isBusy ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Reserving...
                            </>
                          ) : isCancelled ? (
                            "Event cancelled"
                          ) : ev.is_past ? (
                            "Registration closed"
                          ) : ev.is_full ? (
                            "No seats left"
                          ) : (
                            "Reserve event seat"
                          )}
                        </button>
                      ))}

                    {isOrganizer &&
                      (ev.is_owner ? (
                        isConfirmingCancel ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(ev, "CANCELLED")}
                              disabled={isBusy}
                              className="inline-flex flex-1 items-center justify-center rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                            >
                              {isBusy ? "Cancelling..." : "Confirm cancel"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelEventId(null)}
                              disabled={isBusy}
                              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                            >
                              Keep event
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setParticipantsEvent(ev)}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#047857]"
                            >
                              <Users className="h-3.5 w-3.5" />
                              View roster ({ev.registered_count})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEvent(ev);
                                setShowFormModal(true);
                              }}
                              aria-label={`Edit ${ev.title}`}
                              className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white p-2.5 text-stone-600 hover:bg-stone-50 hover:text-[#111827]"
                              title="Edit event"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            {isCancelled ? (
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(ev, "PUBLISHED")}
                                disabled={isBusy}
                                aria-label={`Republish ${ev.title}`}
                                className="inline-flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                                title="Republish event"
                              >
                                <RotateCcw className="h-4 w-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmCancelEventId(ev.id)}
                                disabled={isBusy}
                                aria-label={`Cancel ${ev.title}`}
                                className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                                title="Cancel event"
                              >
                                <Ban className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        )
                      ) : (
                        <p className="text-center text-xs text-stone-500">
                          Managed by {ev.organizer_name}
                          {ev.organizer_organization
                            ? ` · ${ev.organizer_organization}`
                            : ""}
                        </p>
                      ))}

                    {!isStudent && !isOrganizer && (
                      <p className="rounded-xl bg-[#FAF9F5] px-3 py-2 text-center text-xs font-medium text-stone-500">
                        View only
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {showFormModal && (
        <EventFormModal
          event={editingEvent}
          onClose={() => {
            setShowFormModal(false);
            setEditingEvent(null);
          }}
          onSaved={handleEventSaved}
        />
      )}

      {participantsEvent && (
        <ParticipantsModal
          event={participantsEvent}
          onClose={() => setParticipantsEvent(null)}
        />
      )}
    </PageTransition>
  );
}
