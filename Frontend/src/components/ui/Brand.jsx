import { LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { cn, initials } from "../../lib/format.js";

export function LogoMark({ className = "h-7 w-7" }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#18181b" />
      <path
        d="M9 21.5c3.5-1 5.5-4.5 7.5-8.5 1.2-2.4 3.4-3.6 5.5-3"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="22.5" cy="21" r="2.4" fill="#3b6cf6" />
    </svg>
  );
}

export function Logo({ to = "/", className }) {
  return (
    <Link to={to} className={cn("inline-flex items-center gap-2 font-semibold text-zinc-900", className)}>
      <LogoMark />
      <span className="text-[15px] tracking-tight">Inkboard</span>
    </Link>
  );
}

export function Spinner({ label = "Loading", className }) {
  return (
    <div className={cn("flex items-center justify-center gap-2 text-sm text-zinc-500", className)} role="status">
      <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function FullPageSpinner({ label }) {
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner label={label} />
    </div>
  );
}

// Colour chosen deterministically from a user ID, used for avatars and cursors.
const AVATAR_COLORS = ["#3b6cf6", "#e8590c", "#2f9e44", "#ae3ec9", "#d6336c", "#1098ad", "#f08c00", "#5f3dc4"];
export const userColor = (id = "") => {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

export function Avatar({ user, size = "h-8 w-8", className }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white", size, className)}
      style={{ backgroundColor: userColor(user?.id) }}
      title={user?.name}
    >
      {initials(user?.name) || "?"}
    </span>
  );
}
