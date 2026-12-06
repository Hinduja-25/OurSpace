import { env } from "../config/env.js";
import { forbidden } from "../utils/AppError.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const isAllowedOrigin = (origin, host) => {
  if (env.clientOrigins.includes(origin)) return true;

  // Same-origin requests, e.g. when Express serves the built frontend.
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

// CSRF defence for cookie-authenticated requests. Browsers always send an
// Origin header on cross-site state-changing requests, so a foreign Origin is
// rejected. Requests without an Origin (API clients, server-to-server) pass;
// they cannot ride a victim's cookie from a browser. SameSite=Lax cookies are
// the second layer.
export const originCheck = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get("origin");

  if (origin && !isAllowedOrigin(origin, req.get("host"))) {
    throw forbidden("Request origin not allowed");
  }

  next();
};
