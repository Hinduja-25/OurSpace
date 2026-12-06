import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthStore } from "../stores/authStore.js";
import { FullPageSpinner } from "./ui/Brand.jsx";

// Pages that need a signed-in user. Others are sent to login and come back after.
export function ProtectedRoute() {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (status === "idle" || status === "loading") return <FullPageSpinner label="Loading" />;

  if (status === "anonymous") {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return <Outlet />;
}

// Login and sign-up: signed-in users go straight to where they were heading.
export function GuestRoute() {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();

  if (status === "idle" || status === "loading") return <FullPageSpinner label="Loading" />;

  if (status === "authenticated") {
    return <Navigate to={safeNext(new URLSearchParams(location.search).get("next"))} replace />;
  }

  return <Outlet />;
}

// Only allow redirects to paths within this app.
export const safeNext = (next) => (next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
