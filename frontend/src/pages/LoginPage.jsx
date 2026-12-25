import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";

const DEMO_ACCOUNTS = [
  {
    role: "STUDENT",
    label: "Student",
    name: "Aarav Sharma",
    email: "student@campus.edu",
    password: "Student@123",
  },
  {
    role: "ORGANIZER",
    label: "Organizer",
    name: "Meera Iyer",
    email: "organizer@campus.edu",
    password: "Organizer@123",
  },
  {
    role: "FACULTY",
    label: "Faculty",
    name: "Dr. Priya Nair",
    email: "faculty@campus.edu",
    password: "Faculty@123",
  },
  {
    role: "ADMIN",
    label: "Admin",
    name: "Vikram Rao",
    email: "admin@campus.edu",
    password: "Admin@123",
  },
];

function getSafeRedirectTarget(rawNext) {
  if (typeof rawNext !== "string") return "/";
  if (!rawNext.startsWith("/") || rawNext.startsWith("//") || rawNext.includes("\\")) {
    return "/";
  }
  return rawNext;
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeRedirectTarget(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function fillDemo(account) {
    setEmail(account.email);
    setPassword(account.password);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const signedInUser = await login(email, password);
      toast.success(`Signed in as ${signedInUser.name}`);
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(err.message || "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F5]">
      <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
        {/* Left photographic hero panel */}
        <section className="relative min-h-[340px] overflow-hidden bg-[#111827] lg:col-span-6 lg:min-h-screen">
          <img
            src="/campus-hero.jpg"
            alt="Sunlit university campus courtyard and academic building"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#111827]/90 via-[#111827]/40 to-[#111827]/35"
          />

          <div className="relative z-10 flex h-full flex-col justify-between p-8 text-white sm:p-12">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#059669] font-display text-sm font-bold text-white shadow-sm">
                CC
              </span>
              <span className="font-display text-xl font-bold tracking-tight text-white">
                CampusConnect
              </span>
            </div>

            <div className="max-w-lg py-10 lg:py-0">
              <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl">
                Events, OD, and medical leave in one place.
              </h1>
              <p className="mt-4 text-base leading-relaxed text-stone-200">
                Register for campus events, submit OD and medical leave with PDF proof,
                and verify slips with a QR code.
              </p>
            </div>

            <p className="text-sm text-stone-300">
              CampusConnect · Built by Devansh Garg
            </p>
          </div>
        </section>

        {/* Right sign-in panel */}
        <section className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto w-full max-w-md"
          >
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#111827] sm:text-4xl">
              Sign in
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              Use your campus email, or pick a demo account below.
            </p>

            {nextPath !== "/" && (
              <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2.5 text-sm text-orange-900">
                You will return to{" "}
                <span className="font-mono font-semibold">{nextPath}</span> after sign
                in.
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="mt-6 space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
            >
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
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-[#111827]"
                >
                  Campus email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@campus.edu"
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-[#111827]"
                >
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-[#111827] placeholder:text-stone-400 focus:border-[#059669] focus:outline-none focus:ring-3 focus:ring-emerald-500/15"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "Signing in..." : "Sign in to CampusConnect"}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            {/* Clean Demo Accounts quick-fill */}
            <div className="mt-6">
              <p className="text-sm font-medium text-stone-700">Demo accounts</p>
              <div
                className="mt-2.5 grid grid-cols-2 gap-2"
                role="group"
                aria-label="Demo accounts"
              >
                {DEMO_ACCOUNTS.map((account) => {
                  const selected = email === account.email;
                  return (
                    <button
                      key={account.role}
                      type="button"
                      onClick={() => fillDemo(account)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                        selected
                          ? "border-[#EA580C] bg-orange-50 text-[#111827]"
                          : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{account.label}</p>
                        <p className="truncate font-mono text-xs text-stone-500">
                          {account.email}
                        </p>
                      </div>
                      {selected && (
                        <Check className="h-4 w-4 shrink-0 text-[#EA580C]" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                <span className="font-mono">Student@123 / Organizer@123</span>
                <span className="font-mono">Faculty@123 / Admin@123</span>
              </div>
            </div>
          </motion.div>
        </section>
      </div>
    </div>
  );
}
