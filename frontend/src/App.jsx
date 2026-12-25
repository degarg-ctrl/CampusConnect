import { MotionConfig } from "framer-motion";
import { ShieldAlert } from "lucide-react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useSearchParams,
} from "react-router-dom";
import { Toaster } from "sonner";
import AppShell from "./components/AppShell";
import { AuthProvider, useAuth } from "./context/AuthContext";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import DashboardShell from "./pages/DashboardShell";
import EventsPage from "./pages/EventsPage";
import FacultyQueuePage from "./pages/FacultyQueuePage";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import StudentApplicationsPage from "./pages/StudentApplicationsPage";
import VerifyPage from "./pages/VerifyPage";

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF9F5]">
      <div className="text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-stone-200 border-t-[#059669]" />
        <p className="mt-3 text-sm font-medium text-stone-600">
          Checking session...
        </p>
      </div>
    </div>
  );
}

function ProtectedLayout() {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function RequireRole({ allowedRoles, children }) {
  const { user } = useAuth();
  if (!user || !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#111827]">
            Access restricted
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Your account ({user?.role}) cannot open this page.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center rounded-xl bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857]"
          >
            Return to overview
          </Link>
        </div>
      </div>
    );
  }
  return children;
}

function LoginRoute() {
  const { isAuthenticated, loading } = useAuth();
  const [searchParams] = useSearchParams();
  if (loading) return <FullScreenLoader />;
  if (isAuthenticated) {
    const rawNext = searchParams.get("next");
    const safeNext =
      rawNext &&
      rawNext.startsWith("/") &&
      !rawNext.startsWith("//") &&
      !rawNext.includes("\\")
        ? rawNext
        : "/";
    return <Navigate to={safeNext} replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            <Route path="/verify/:token" element={<VerifyPage />} />
            <Route element={<ProtectedLayout />}>
              <Route path="/" element={<DashboardShell />} />
              <Route path="/events" element={<EventsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route
                path="/applications"
                element={
                  <RequireRole allowedRoles={["STUDENT"]}>
                    <StudentApplicationsPage />
                  </RequireRole>
                }
              />
              <Route
                path="/faculty-queue"
                element={
                  <RequireRole allowedRoles={["FACULTY"]}>
                    <FacultyQueuePage />
                  </RequireRole>
                }
              />
              <Route
                path="/admin"
                element={
                  <RequireRole allowedRoles={["ADMIN"]}>
                    <AdminDashboardPage />
                  </RequireRole>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="bottom-right" richColors closeButton />
      </AuthProvider>
    </MotionConfig>
  );
}
