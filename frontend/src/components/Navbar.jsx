const ROLE_STYLES = {
  STUDENT: {
    label: "Student",
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dot: "bg-emerald-600",
  },
  ORGANIZER: {
    label: "Organizer",
    badge: "bg-orange-50 text-orange-800 ring-orange-200",
    dot: "bg-orange-600",
  },
  FACULTY: {
    label: "Faculty",
    badge: "bg-teal-50 text-teal-800 ring-teal-200",
    dot: "bg-teal-600",
  },
  ADMIN: {
    label: "Admin",
    badge: "bg-stone-100 text-stone-800 ring-stone-200",
    dot: "bg-stone-600",
  },
};

export function RoleBadge({ role }) {
  const style = ROLE_STYLES[role] || {
    label: role,
    badge: "bg-stone-100 text-stone-700 ring-stone-200",
    dot: "bg-stone-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}

export { default } from "./AppShell";
