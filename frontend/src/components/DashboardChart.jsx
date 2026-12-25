import { BarChart3 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg shadow-stone-900/5">
      <p className="font-semibold text-[#111827]">{label}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((entry) => (
          <div
            key={entry.dataKey}
            className="flex items-center justify-between gap-4 text-stone-600"
          >
            <span className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-semibold text-[#111827] tabular-nums">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyChart({ message }) {
  return (
    <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-[#FAF9F5] px-6 text-center">
      <BarChart3 className="h-6 w-6 text-stone-300" />
      <p className="mt-2 text-sm font-medium text-stone-600">{message}</p>
    </div>
  );
}

export default function DashboardChart({ role, stats, applications, events }) {
  if (role === "STUDENT" || role === "FACULTY") {
    const groups = [
      { key: "STANDARD_OD", label: "Standard OD" },
      { key: "PRESENT_OD", label: "Present OD" },
      { key: "MEDICAL_LEAVE", label: "Medical Leave" },
    ];
    const data = groups.map((g) => {
      const subset = (applications || []).filter((a) => a.app_type === g.key);
      return {
        name: g.label,
        Pending: subset.filter((a) => a.status === "PENDING").length,
        Approved: subset.filter((a) => a.status === "APPROVED").length,
        Rejected: subset.filter((a) => a.status === "REJECTED").length,
      };
    });

    if ((applications || []).length === 0) {
      return <EmptyChart message="No applications to display yet." />;
    }

    return (
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: "#44403C", fontSize: 12 }}
              axisLine={{ stroke: "#E7E5E4" }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: "#78716C", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F5F5F4" }} />
            <Bar dataKey="Pending" stackId="a" fill="#EA580C" maxBarSize={48} />
            <Bar dataKey="Approved" stackId="a" fill="#059669" maxBarSize={48} />
            <Bar
              dataKey="Rejected"
              stackId="a"
              fill="#E11D48"
              radius={[6, 6, 0, 0]}
              maxBarSize={48}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (role === "ORGANIZER") {
    const published = (events || [])
      .filter((ev) => ev.status === "PUBLISHED")
      .slice(0, 6);

    if (published.length === 0) {
      return <EmptyChart message="Publish an event to view seat usage." />;
    }

    const data = published.map((ev) => ({
      name: ev.title.length > 16 ? `${ev.title.slice(0, 15)}...` : ev.title,
      Registered: ev.registered_count,
      Open: Math.max(0, ev.capacity - ev.registered_count),
    }));

    return (
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: "#44403C", fontSize: 12 }}
              axisLine={{ stroke: "#E7E5E4" }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: "#78716C", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F5F5F4" }} />
            <Bar dataKey="Registered" stackId="cap" fill="#059669" maxBarSize={44} />
            <Bar
              dataKey="Open"
              stackId="cap"
              fill="#D6D3D1"
              radius={[6, 6, 0, 0]}
              maxBarSize={44}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const adminData = (stats || []).map((item) => ({
    name: item.label.replace(" Applications", " Apps"),
    Count: item.value,
  }));

  if (adminData.every((d) => d.Count === 0)) {
    return <EmptyChart message="No portal activity recorded yet." />;
  }

  return (
    <div className="h-[250px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={adminData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: "#44403C", fontSize: 12 }}
            axisLine={{ stroke: "#E7E5E4" }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "#78716C", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "#F5F5F4" }} />
          <Bar dataKey="Count" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={52} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
