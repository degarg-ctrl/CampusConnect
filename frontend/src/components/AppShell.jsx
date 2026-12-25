import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { RoleBadge } from "./Navbar";
import NotificationsPopover from "./NotificationsPopover";

// Tight 3-link maximum primary navigation per role.
const NAV_BY_ROLE = {
  STUDENT: [
    { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/events", label: "Events", icon: CalendarDays },
    { to: "/applications", label: "Applications", icon: FileText },
  ],
  ORGANIZER: [
    { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/events", label: "Events", icon: CalendarDays },
  ],
  FACULTY: [
    { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/faculty-queue", label: "Review queue", icon: ClipboardCheck },
    { to: "/events", label: "Events", icon: CalendarDays },
  ],
  ADMIN: [
    { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/admin", label: "Admin", icon: ShieldCheck },
    { to: "/events", label: "Events", icon: CalendarDays },
  ],
};

function getInitials(name = "") {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function handleEsc(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open account menu"
        className="inline-flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-left transition-colors hover:border-stone-300 hover:bg-stone-50"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#065F46] text-xs font-semibold text-white">
          {getInitials(user.name)}
        </span>
        <span className="hidden text-sm font-medium text-[#111827] sm:inline">
          {user.name.split(" ")[0]}
        </span>
        <ChevronDown className="h-4 w-4 text-stone-400" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            role="menu"
            className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-stone-200 bg-white p-2 shadow-xl shadow-stone-900/10"
          >
            <div className="border-b border-stone-100 px-3 py-2.5">
              <p className="truncate text-sm font-semibold text-[#111827]">
                {user.name}
              </p>
              <p className="mt-0.5 truncate text-xs text-stone-500">{user.email}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <RoleBadge role={user.role} />
                <span className="font-mono text-xs text-stone-500">
                  {user.roll_or_emp_id}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                {user.department}
                {user.organization ? ` · ${user.organization}` : ""}
              </p>
            </div>

            <Link
              to="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[#111827] transition-colors hover:bg-stone-100"
            >
              <UserRound className="h-4 w-4 text-stone-500" />
              Profile settings
            </Link>

            <button
              type="button"
              role="menuitem"
              onClick={onLogout}
              className="mt-0.5 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" />
              Sign out of CampusConnect
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  if (!user) return null;

  const navItems = NAV_BY_ROLE[user.role] || [];

  function handleLogout() {
    logout();
    toast.success("Signed out of CampusConnect.");
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F5]">
      {/* Clean single-row top navigation bar (max 3 links per role) */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <NavLink to="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#065F46] font-display text-sm font-bold text-white">
                CC
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-[#111827]">
                CampusConnect
              </span>
            </NavLink>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
              {navItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-emerald-50 text-[#065F46]"
                        : "text-stone-600 hover:bg-stone-100 hover:text-[#111827]"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`h-4 w-4 ${
                          isActive ? "text-[#059669]" : "text-stone-400"
                        }`}
                      />
                      <span>{label}</span>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-3.5 right-3.5 h-0.5 rounded-full bg-[#EA580C]"
                        />
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <NotificationsPopover />
            <UserMenu user={user} onLogout={handleLogout} />
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 bg-white text-[#111827] hover:bg-stone-50 md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile slide-over menu */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-stone-900/40 backdrop-blur-[1px] md:hidden"
            />
            <motion.aside
              initial={{ x: 280 }}
              animate={{ x: 0 }}
              exit={{ x: 280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 right-0 z-50 flex w-72 flex-col border-l border-stone-200 bg-white p-4 shadow-2xl md:hidden"
            >
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <span className="font-display text-base font-bold text-[#111827]">
                  Menu
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-4 flex-1 space-y-1.5" aria-label="Mobile navigation">
                {navItems.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                        isActive
                          ? "bg-emerald-50 text-[#065F46]"
                          : "text-stone-700 hover:bg-stone-100"
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </NavLink>
                ))}
                <NavLink
                  to="/profile"
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      isActive
                        ? "bg-emerald-50 text-[#065F46]"
                        : "text-stone-700 hover:bg-stone-100"
                    }`
                  }
                >
                  <UserRound className="h-4 w-4" />
                  Profile settings
                </NavLink>
              </nav>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-stone-200/80 bg-white/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-sm text-stone-500 sm:px-6 lg:px-8">
          <span>CampusConnect · Built by Devansh Garg</span>
          <span className="font-mono text-xs text-stone-400">
            Events, OD and medical leave portal
          </span>
        </div>
      </footer>
    </div>
  );
}
