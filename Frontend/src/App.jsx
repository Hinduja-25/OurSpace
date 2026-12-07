import { lazy, Suspense, useEffect } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { setUnauthorizedHandler } from "./api/client.js";
import { useAuthStore } from "./stores/authStore.js";
import { toast } from "./stores/toastStore.js";
import { syncNotificationsWithAuth } from "./realtime/notifications.js";
import { ProtectedRoute, GuestRoute } from "./components/RouteGuards.jsx";
import Toaster from "./components/ui/Toaster.jsx";
import Button from "./components/ui/Button.jsx";
import { FullPageSpinner } from "./components/ui/Brand.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import { LoginPage, SignupPage } from "./pages/AuthPages.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import JoinPage from "./pages/JoinPage.jsx";

// The board workspace pulls in the canvas library, so load it only when needed.
const BoardPage = lazy(() => import("./pages/BoardPage.jsx"));

function NotFoundPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-lg font-semibold text-zinc-900">Page not found</h1>
      <p className="text-sm text-zinc-600">The page you're looking for doesn't exist.</p>
      <Link to="/">
        <Button variant="secondary">Go home</Button>
      </Link>
    </div>
  );
}

export default function App() {
  const init = useAuthStore((s) => s.init);

  useEffect(() => {
    init();

    // Any 401 from the API means the session is gone; route guards then
    // redirect to the login page.
    setUnauthorizedHandler((code) => {
      if (useAuthStore.getState().status !== "authenticated") return;
      useAuthStore.getState().clearSession();
      toast.error(
        code === "SESSION_EXPIRED" ? "Your session expired. Please log in again." : "Please log in again to continue."
      );
    });
  }, [init]);

  // Live notifications for whoever is signed in.
  useEffect(() => syncNotificationsWithAuth(), []);

  return (
    <>
      <Routes>
        <Route path="/" element={<LandingPage />} />

        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route
            path="/b/:boardId"
            element={
              <Suspense fallback={<FullPageSpinner label="Opening board" />}>
                <BoardPage />
              </Suspense>
            }
          />
          <Route path="/join/:token" element={<JoinPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster />
    </>
  );
}
