import {
  AlertCircle,
  Lock,
  Save,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { authApi } from "../api";
import { RoleBadge } from "../components/Navbar";
import PageTransition from "../components/PageTransition";
import { useAuth } from "../context/AuthContext";

const FIELD_META = {
  department: {
    label: "Department",
    placeholder: "e.g. Computer Science",
    maxLength: 120,
    required: true,
    helper: "Academic department shown on reviews and campus listings.",
  },
  organization: {
    label: "Organization or club",
    placeholder: "e.g. Campus Student Council",
    maxLength: 140,
    helper: "Displayed alongside events you manage.",
  },
  designation: {
    label: "Designation",
    placeholder: "e.g. Associate Professor or Club Lead",
    maxLength: 120,
    helper: "Your role title within the department or campus body.",
  },
  semester_or_year: {
    label: "Semester or year",
    placeholder: "e.g. Semester 6",
    maxLength: 60,
    helper: "Your current academic semester or year.",
  },
  section: {
    label: "Section",
    placeholder: "e.g. Section A",
    maxLength: 40,
    helper: "Your class section or batch.",
  },
  phone: {
    label: "Phone number",
    placeholder: "e.g. +91 98450 22042",
    maxLength: 30,
    helper: "Used for urgent event or leave coordination.",
  },
  bio: {
    label: "Short bio or notes",
    placeholder: "Office hours, clubs, or contact notes",
    maxLength: 500,
    multiline: true,
  },
};

const LOCKED_DISPLAY_ROWS = [
  { key: "name", label: "Full name", mono: false },
  { key: "roll_or_emp_id", label: "Roll or employee ID", mono: true },
  { key: "email", label: "Campus email", mono: true },
  { key: "role", label: "Account role", mono: false },
  { key: "department", label: "Department", mono: false },
  { key: "advisor_id", label: "Assigned faculty advisor", mono: false },
];

const FALLBACK_EDITABLE_BY_ROLE = {
  STUDENT: ["phone", "semester_or_year", "section", "bio"],
  ORGANIZER: ["organization", "designation", "phone", "bio"],
  FACULTY: ["department", "designation", "phone", "bio"],
  ADMIN: ["department", "organization", "designation", "phone", "bio"],
};

function getInitials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function buildFormState(profile, editableFields) {
  const next = {};
  for (const field of editableFields) {
    next[field] = profile?.[field] || "";
  }
  return next;
}

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(true);

  const editableFields = useMemo(() => {
    if (Array.isArray(user?.editable_fields) && user.editable_fields.length > 0) {
      return user.editable_fields.filter((key) => Boolean(FIELD_META[key]));
    }
    return FALLBACK_EDITABLE_BY_ROLE[user?.role] || [];
  }, [user]);

  useEffect(() => {
    let active = true;
    async function refreshProfile() {
      try {
        const latest = await authApi.me();
        if (!active) return;
        updateUser(latest);
        const fields =
          Array.isArray(latest.editable_fields) && latest.editable_fields.length > 0
            ? latest.editable_fields.filter((key) => Boolean(FIELD_META[key]))
            : FALLBACK_EDITABLE_BY_ROLE[latest.role] || [];
        setForm(buildFormState(latest, fields));
      } catch {
        // Keep current session profile in place if background refresh fails.
      } finally {
        if (active) setRefreshing(false);
      }
    }
    refreshProfile();
    return () => {
      active = false;
    };
  }, [updateUser]);

  useEffect(() => {
    if (user) {
      setForm(buildFormState(user, editableFields));
    }
    // Reset only when the authenticated user ID changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const changedPayload = useMemo(() => {
    if (!user) return {};
    const diff = {};
    for (const field of editableFields) {
      const currentVal = (user[field] || "").trim();
      const nextVal = (form[field] || "").trim();
      if (nextVal !== currentVal) {
        diff[field] = nextVal;
      }
    }
    return diff;
  }, [editableFields, form, user]);

  const hasChanges = Object.keys(changedPayload).length > 0;

  const lockedRows = useMemo(() => {
    if (!user) return [];
    return LOCKED_DISPLAY_ROWS.filter((row) => {
      if (row.key === "advisor_id" && user.role !== "STUDENT") {
        return false;
      }
      return !editableFields.includes(row.key);
    });
  }, [editableFields, user]);

  function getLockedValue(key) {
    if (!user) return "";
    if (key === "advisor_id") {
      return user.advisor_name || "Not assigned";
    }
    if (key === "role") {
      return user.role.charAt(0) + user.role.slice(1).toLowerCase();
    }
    return user[key] || "Not set";
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!hasChanges) return;

    setError("");
    if (
      editableFields.includes("department") &&
      "department" in changedPayload &&
      changedPayload.department.length < 2
    ) {
      setError("Department must be at least 2 characters long.");
      return;
    }

    setSaving(true);
    try {
      const updated = await authApi.updateProfile(changedPayload);
      updateUser(updated);
      setForm(buildFormState(updated, editableFields));
      toast.success("Profile details saved.");
    } catch (err) {
      setError(err.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setError("");
    setForm(buildFormState(user, editableFields));
  }

  if (!user) return null;

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="font-display text-4xl font-bold tracking-tight text-[#111827] sm:text-5xl">
          Profile settings
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Update the contact and campus details allowed for your role. Identity records
          stay locked for verification security.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: identity card + locked fields */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-3xl bg-[#065F46] p-7 text-white">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 font-display text-xl font-bold text-white ring-1 ring-white/20">
                {getInitials(user.name)}
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-display text-2xl font-bold">
                  {user.name}
                </h2>
                <p className="mt-0.5 truncate font-mono text-xs text-emerald-100">
                  {user.roll_or_emp_id}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/15 pt-4">
              <RoleBadge role={user.role} />
              <span className="text-sm text-emerald-50">{user.department}</span>
            </div>

            {user.organization && (
              <p className="mt-3 text-sm text-emerald-100">
                Organization: {user.organization}
              </p>
            )}
            {user.designation && (
              <p className="mt-1 text-sm text-emerald-100">
                {user.designation}
              </p>
            )}
            {user.role === "STUDENT" && (user.semester_or_year || user.section) && (
              <p className="mt-1 text-sm text-emerald-100">
                {[user.semester_or_year, user.section].filter(Boolean).join(" · ")}
              </p>
            )}
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#059669]" />
              <h2 className="font-display text-lg font-bold text-[#111827]">
                Locked identity records
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-stone-600">
              These fields appear on QR slips, rosters, and approvals, so only an
              administrator can update them.
            </p>

            <dl className="mt-5 divide-y divide-stone-100">
              {lockedRows.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <dt className="text-sm text-stone-500">{row.label}</dt>
                  <dd
                    className={`truncate text-right text-sm font-medium text-[#111827] ${
                      row.mono ? "font-mono text-xs" : ""
                    }`}
                  >
                    {getLockedValue(row.key)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        {/* Right column: editable form */}
        <section className="rounded-3xl border border-stone-200 bg-white p-7 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[#111827]">
                Editable details
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Changes save immediately and are recorded in the audit trail.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-[#065F46]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Role verified
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {refreshing ? (
            <div className="mt-6 space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-stone-100" />
              ))}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              {editableFields.map((fieldKey) => {
                const meta = FIELD_META[fieldKey];
                const inputId = `profile-${fieldKey}`;
                return (
                  <div key={fieldKey}>
                    <label
                      htmlFor={inputId}
                      className="block text-sm font-medium text-[#111827]"
                    >
                      {meta.label}
                      {meta.required && <span className="ml-1 text-rose-600">*</span>}
                    </label>
                    {meta.multiline ? (
                      <textarea
                        id={inputId}
                        rows={4}
                        maxLength={meta.maxLength}
                        value={form[fieldKey] ?? ""}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                        }
                        placeholder={meta.placeholder}
                        className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    ) : (
                      <input
                        id={inputId}
                        type="text"
                        required={Boolean(meta.required)}
                        maxLength={meta.maxLength}
                        value={form[fieldKey] ?? ""}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                        }
                        placeholder={meta.placeholder}
                        className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    )}
                    {meta.helper && (
                      <p className="mt-1 text-xs text-stone-500">{meta.helper}</p>
                    )}
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-stone-100 pt-5">
                {hasChanges && (
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={saving}
                    className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
                  >
                    Discard changes
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!hasChanges || saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Saving changes..." : "Save profile changes"}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </PageTransition>
  );
}
