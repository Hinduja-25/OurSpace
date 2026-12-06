import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "../stores/authStore.js";
import { errorMessage } from "../api/client.js";
import { safeNext } from "../components/RouteGuards.jsx";
import { Logo } from "../components/ui/Brand.jsx";
import Button from "../components/ui/Button.jsx";
import TextField from "../components/ui/TextField.jsx";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-zinc-50/60 px-4 py-12">
      <Logo className="mb-8" />
      <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-zinc-900">{title}</h1>
        <p className="mt-1 text-sm text-zinc-600">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>
      <p className="mt-6 text-sm text-zinc-600">{footer}</p>
    </div>
  );
}

const useAuthRedirect = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = params.get("next");
  return {
    query: next ? `?next=${encodeURIComponent(next)}` : "",
    go: () => navigate(safeNext(next), { replace: true }),
  };
};

export function LoginPage() {
  const login = useAuthStore((s) => s.login);
  const redirect = useAuthRedirect();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = "Log in · Inkboard";
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError("Email and password are required");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await login({ email: form.email.trim(), password: form.password });
      redirect.go();
    } catch (err) {
      setError(errorMessage(err, "Could not log in"));
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Log in"
      subtitle="Welcome back. Pick up where you left off."
      footer={
        <>
          New here?{" "}
          <Link to={`/signup${redirect.query}`} className="font-medium text-accent hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" loading={loading}>
          Log in
        </Button>
      </form>
    </AuthLayout>
  );
}

// Mirrors the server's rules so most mistakes are caught before submitting.
const validateSignup = ({ name, email, password }) => {
  const errors = {};
  if (name.trim().length < 2 || name.trim().length > 50) errors.name = "Name must be between 2 and 50 characters";
  if (!EMAIL_REGEX.test(email.trim()) || email.trim().length > 254) errors.email = "Please provide a valid email";
  if (password.length < 8) errors.password = "Use at least 8 characters";
  else if (new TextEncoder().encode(password).length > 72) errors.password = "Password is too long";
  return errors;
};

export function SignupPage() {
  const register = useAuthStore((s) => s.register);
  const redirect = useAuthRedirect();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = "Sign up · Inkboard";
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const found = validateSignup(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setLoading(true);
    setError("");
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      redirect.go();
    } catch (err) {
      setError(errorMessage(err, "Could not create your account"));
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Free, and ready in a few seconds."
      footer={
        <>
          Already have an account?{" "}
          <Link to={`/login${redirect.query}`} className="font-medium text-accent hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField
          label="Name"
          autoComplete="name"
          value={form.name}
          error={errors.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={form.email}
          error={errors.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          error={errors.password}
          hint="At least 8 characters."
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        {error && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" loading={loading}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
