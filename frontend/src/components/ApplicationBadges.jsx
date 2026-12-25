export const APP_TYPE_META = {
  STANDARD_OD: {
    label: "Standard OD",
    shortLabel: "Std OD",
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dot: "bg-emerald-600",
    description: "Campus or external event attendance exemption",
    ruleHint: "Link a registered event or attach a proof PDF.",
  },
  PRESENT_OD: {
    label: "Present OD",
    shortLabel: "Present OD",
    badge: "bg-orange-50 text-orange-800 ring-orange-200",
    dot: "bg-orange-600",
    description: "Official duty, placement, or fest representation",
    ruleHint: "Exempt from regular OD cap. PDF proof optional.",
  },
  MEDICAL_LEAVE: {
    label: "Medical Leave",
    shortLabel: "Medical",
    badge: "bg-rose-50 text-rose-800 ring-rose-200",
    dot: "bg-rose-600",
    description: "Health leave with private medical certificate",
    ruleHint: "Medical certificate PDF required (max 5 MB).",
  },
};

export const APP_STATUS_META = {
  PENDING: {
    label: "Pending",
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    dot: "bg-amber-500",
  },
  APPROVED: {
    label: "Approved",
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dot: "bg-emerald-600",
  },
  REJECTED: {
    label: "Rejected",
    badge: "bg-rose-50 text-rose-800 ring-rose-200",
    dot: "bg-rose-600",
  },
};

export function ApplicationTypeBadge({ appType }) {
  const meta = APP_TYPE_META[appType] || {
    label: appType,
    badge: "bg-stone-100 text-stone-700 ring-stone-200",
    dot: "bg-stone-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function ApplicationStatusBadge({ status }) {
  const meta = APP_STATUS_META[status] || {
    label: status,
    badge: "bg-stone-100 text-stone-700 ring-stone-200",
    dot: "bg-stone-400",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function StatusDotPill({ tone = "slate", label }) {
  const styles = {
    emerald: {
      pill: "bg-emerald-50 text-emerald-800 ring-emerald-200",
      dot: "bg-emerald-600",
    },
    coral: {
      pill: "bg-orange-50 text-orange-800 ring-orange-200",
      dot: "bg-orange-600",
    },
    amber: {
      pill: "bg-amber-50 text-amber-800 ring-amber-200",
      dot: "bg-amber-500",
    },
    rose: {
      pill: "bg-rose-50 text-rose-800 ring-rose-200",
      dot: "bg-rose-600",
    },
    slate: {
      pill: "bg-stone-100 text-stone-700 ring-stone-200",
      dot: "bg-stone-400",
    },
  };
  const chosen = styles[tone] || styles.slate;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${chosen.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${chosen.dot}`} />
      {label}
    </span>
  );
}

export function formatIsoDate(isoDate) {
  if (!isoDate) return "None";
  const [y, m, d] = isoDate.split("-").map(Number);
  const parsed = new Date(y, m - 1, d);
  return parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateRange(startDate, endDate) {
  if (!startDate) return "None";
  if (startDate === endDate) return formatIsoDate(startDate);
  return `${formatIsoDate(startDate)} to ${formatIsoDate(endDate)}`;
}

export function formatDateTime(isoString) {
  if (!isoString) return "None";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
