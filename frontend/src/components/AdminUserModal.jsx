import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Eye, EyeOff, UserPlus, UserRoundPen, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { adminApi } from "../api";
import { RoleBadge } from "./Navbar";

const ROLE_OPTIONS = [
  {
    value: "STUDENT",
    label: "Student",
    hint: "Registers for events and submits OD or leave.",
  },
  {
    value: "FACULTY",
    label: "Faculty",
    hint: "Reviews assigned applications and QR proofs.",
  },
  {
    value: "ORGANIZER",
    label: "Event manager",
    hint: "Creates events and manages participant rosters.",
  },
];

function initialForm(user) {
  if (!user) {
    return {
      role: "STUDENT",
      name: "",
      roll_or_emp_id: "",
      email: "",
      password: "",
      department: "",
      advisor_id: "",
      organization: "",
      designation: "",
      semester_or_year: "",
      section: "",
      phone: "",
      bio: "",
    };
  }
  return {
    role: user.role,
    name: user.name || "",
    roll_or_emp_id: user.roll_or_emp_id || "",
    email: user.email || "",
    password: "",
    department: user.department || "",
    advisor_id: user.advisor_id ? String(user.advisor_id) : "",
    organization: user.organization || "",
    designation: user.designation || "",
    semester_or_year: user.semester_or_year || "",
    section: user.section || "",
    phone: user.phone || "",
    bio: user.bio || "",
  };
}

export default function AdminUserModal({
  open,
  user,
  facultyUsers = [],
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(user);
  const [form, setForm] = useState(() => initialForm(user));
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(initialForm(user));
      setShowPassword(false);
      setError("");
    }
  }, [open, user]);

  useEffect(() => {
    if (!open) return undefined;
    function handleKey(e) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose, submitting]);

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      if (isEdit) {
        const payload = {
          name: form.name.trim(),
          roll_or_emp_id: form.roll_or_emp_id.trim(),
          email: form.email.trim(),
          department: form.department.trim(),
          phone: form.phone.trim(),
          bio: form.bio.trim(),
        };
        if (form.role === "STUDENT") {
          payload.advisor_id = form.advisor_id ? Number(form.advisor_id) : null;
          payload.semester_or_year = form.semester_or_year.trim();
          payload.section = form.section.trim();
        }
        if (form.role === "ORGANIZER" || form.role === "ADMIN") {
          payload.organization = form.organization.trim();
          payload.designation = form.designation.trim();
        }
        if (form.role === "FACULTY") {
          payload.designation = form.designation.trim();
        }
        const updated = await adminApi.updateUser(user.id, payload);
        toast.success(`Updated account for ${updated.name}.`);
        onSaved(updated);
      } else {
        const payload = {
          role: form.role,
          name: form.name.trim(),
          roll_or_emp_id: form.roll_or_emp_id.trim(),
          email: form.email.trim(),
          password: form.password,
          department: form.department.trim(),
          phone: form.phone.trim() || null,
          bio: form.bio.trim() || null,
        };
        if (form.role === "STUDENT") {
          payload.advisor_id = form.advisor_id ? Number(form.advisor_id) : null;
          payload.semester_or_year = form.semester_or_year.trim() || null;
          payload.section = form.section.trim() || null;
        }
        if (form.role === "ORGANIZER") {
          payload.organization = form.organization.trim() || null;
          payload.designation = form.designation.trim() || null;
        }
        if (form.role === "FACULTY") {
          payload.designation = form.designation.trim() || null;
        }
        const created = await adminApi.createUser(payload);
        toast.success(`Created ${created.role.toLowerCase()} account for ${created.name}.`);
        onSaved(created);
      }
      onClose();
    } catch (err) {
      setError(err.message || "Could not save user account.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-user-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !submitting && onClose()}
            className="fixed inset-0 bg-stone-900/50 backdrop-blur-[1px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-100 px-6 py-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-[#059669]">
                  {isEdit ? (
                    <UserRoundPen className="h-5 w-5" />
                  ) : (
                    <UserPlus className="h-5 w-5" />
                  )}
                </span>
                <div>
                  <h2
                    id="admin-user-modal-title"
                    className="font-display text-xl font-bold text-[#111827]"
                  >
                    {isEdit ? "Edit user account" : "Add campus user"}
                  </h2>
                  <p className="text-sm text-stone-500">
                    {isEdit
                      ? "Update locked identity fields, advisor assignment, or profile details."
                      : "Create a student, faculty, or event manager account."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto px-6 py-5"
            >
              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Role selector on create, fixed badge on edit */}
              {isEdit ? (
                <div className="mb-5 flex items-center justify-between rounded-2xl border border-stone-200 bg-[#FAF9F5] px-4 py-3">
                  <span className="text-sm text-stone-600">Account role (fixed)</span>
                  <RoleBadge role={form.role} />
                </div>
              ) : (
                <fieldset className="mb-5">
                  <legend className="text-sm font-medium text-[#111827]">
                    Account role
                  </legend>
                  <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {ROLE_OPTIONS.map((opt) => {
                      const active = form.role === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateField("role", opt.value)}
                          className={`rounded-2xl border p-3.5 text-left transition-colors ${
                            active
                              ? "border-[#059669] bg-emerald-50/70 ring-1 ring-[#059669]"
                              : "border-stone-200 bg-white hover:border-stone-300"
                          }`}
                        >
                          <p className="text-sm font-semibold text-[#111827]">
                            {opt.label}
                          </p>
                          <p className="mt-1 text-xs leading-snug text-stone-600">
                            {opt.hint}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-user-name"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Full name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="admin-user-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => updateField("name", e.target.value)}
                    placeholder="e.g. Rohan Verma"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-user-id"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Roll or employee ID <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="admin-user-id"
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    value={form.roll_or_emp_id}
                    onChange={(e) => updateField("roll_or_emp_id", e.target.value)}
                    placeholder={
                      form.role === "STUDENT"
                        ? "e.g. CS2024-088"
                        : form.role === "FACULTY"
                          ? "e.g. FAC-312"
                          : "e.g. ORG-204"
                    }
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 font-mono text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-user-email"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Campus email <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="admin-user-email"
                    type="email"
                    required
                    maxLength={255}
                    value={form.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    placeholder="name@campus.edu"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-user-dept"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Department <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="admin-user-dept"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.department}
                    onChange={(e) => updateField("department", e.target.value)}
                    placeholder={
                      form.role === "ORGANIZER"
                        ? "e.g. Student Affairs"
                        : "e.g. Computer Science"
                    }
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                {!isEdit && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="admin-user-password"
                      className="block text-sm font-medium text-[#111827]"
                    >
                      Initial password <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="admin-user-password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        maxLength={128}
                        value={form.password}
                        onChange={(e) => updateField("password", e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 pr-11 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {form.role === "STUDENT" && (
                  <>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="admin-user-advisor"
                        className="block text-sm font-medium text-[#111827]"
                      >
                        Assigned faculty advisor
                      </label>
                      <select
                        id="admin-user-advisor"
                        value={form.advisor_id}
                        onChange={(e) => updateField("advisor_id", e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      >
                        <option value="">No advisor assigned yet</option>
                        {facultyUsers.map((fac) => (
                          <option key={fac.id} value={fac.id}>
                            {fac.name} ({fac.department})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-user-semester"
                        className="block text-sm font-medium text-[#111827]"
                      >
                        Semester or year
                      </label>
                      <input
                        id="admin-user-semester"
                        type="text"
                        maxLength={60}
                        value={form.semester_or_year}
                        onChange={(e) => updateField("semester_or_year", e.target.value)}
                        placeholder="e.g. Semester 4"
                        className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-user-section"
                        className="block text-sm font-medium text-[#111827]"
                      >
                        Section
                      </label>
                      <input
                        id="admin-user-section"
                        type="text"
                        maxLength={40}
                        value={form.section}
                        onChange={(e) => updateField("section", e.target.value)}
                        placeholder="e.g. Section B"
                        className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                      />
                    </div>
                  </>
                )}

                {(form.role === "ORGANIZER" || form.role === "ADMIN") && (
                  <div>
                    <label
                      htmlFor="admin-user-org"
                      className="block text-sm font-medium text-[#111827]"
                    >
                      Organization or club
                    </label>
                    <input
                      id="admin-user-org"
                      type="text"
                      maxLength={140}
                      value={form.organization}
                      onChange={(e) => updateField("organization", e.target.value)}
                      placeholder="e.g. Robotics Society"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                )}

                {(form.role === "FACULTY" ||
                  form.role === "ORGANIZER" ||
                  form.role === "ADMIN") && (
                  <div className={form.role === "FACULTY" ? "sm:col-span-2" : ""}>
                    <label
                      htmlFor="admin-user-designation"
                      className="block text-sm font-medium text-[#111827]"
                    >
                      Designation
                    </label>
                    <input
                      id="admin-user-designation"
                      type="text"
                      maxLength={120}
                      value={form.designation}
                      onChange={(e) => updateField("designation", e.target.value)}
                      placeholder={
                        form.role === "FACULTY"
                          ? "e.g. Assistant Professor"
                          : "e.g. Event Coordinator"
                      }
                      className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-user-phone"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Phone number
                  </label>
                  <input
                    id="admin-user-phone"
                    type="text"
                    maxLength={30}
                    value={form.phone}
                    onChange={(e) => updateField("phone", e.target.value)}
                    placeholder="e.g. +91 98450 00000"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="admin-user-bio"
                    className="block text-sm font-medium text-[#111827]"
                  >
                    Notes or bio
                  </label>
                  <textarea
                    id="admin-user-bio"
                    rows={2}
                    maxLength={500}
                    value={form.bio}
                    onChange={(e) => updateField("bio", e.target.value)}
                    placeholder="Optional profile note"
                    className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-[#111827] focus:border-[#059669] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-3 border-t border-stone-100 pt-5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#059669] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                >
                  {submitting
                    ? isEdit
                      ? "Saving account..."
                      : "Creating account..."
                    : isEdit
                      ? "Save user changes"
                      : "Create user account"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
