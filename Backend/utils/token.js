import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { unauthorized } from "./AppError.js";

export const signToken = (userId) =>
  jwt.sign({ id: userId.toString() }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });

// Short-lived token for opening a Socket.IO connection to another origin
// (e.g. frontend on Vercel, backend on Render), where the session cookie is
// not sent. It is valid only for sockets, never for REST requests.
const SOCKET_TICKET = "socket";
export const SOCKET_TICKET_TTL_SECONDS = 60;

export const signSocketTicket = (userId, sessionExpiresAt) =>
  jwt.sign({ id: userId.toString(), use: SOCKET_TICKET, sessionExp: sessionExpiresAt }, env.JWT_SECRET, {
    expiresIn: SOCKET_TICKET_TTL_SECONDS,
  });

const decodeVerified = (token) => {
  let decoded;

  try {
    decoded = jwt.verify(token, env.JWT_SECRET);
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw unauthorized("Your session has expired. Please log in again.", "SESSION_EXPIRED");
    }
    throw unauthorized("Invalid or expired token", "INVALID_TOKEN");
  }

  if (!decoded?.id || !mongoose.isValidObjectId(decoded.id)) {
    throw unauthorized("Invalid token", "INVALID_TOKEN");
  }

  return decoded;
};

// Returns the user ID from a session token, or throws a 401 AppError.
export const verifyToken = (token) => {
  const decoded = decodeVerified(token);
  if (decoded.use === SOCKET_TICKET) throw unauthorized("Invalid token", "INVALID_TOKEN");
  return decoded.id;
};

/**
 * For the Socket.IO handshake: accepts a session token or a socket ticket.
 * Returns the user ID and when the underlying session ends, so a connection
 * opened with a 60-second ticket still lives as long as the session.
 */
export const verifySocketCredential = (token) => {
  const decoded = decodeVerified(token);
  const sessionExp = decoded.use === SOCKET_TICKET ? decoded.sessionExp : decoded.exp;
  return { userId: decoded.id, expiresAt: (Number(sessionExp) || 0) * 1000 };
};

const baseCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax",
  path: "/",
});

export const setAuthCookie = (res, token) => {
  const { exp } = jwt.decode(token);
  res.cookie(env.COOKIE_NAME, token, {
    ...baseCookieOptions(),
    maxAge: Math.max(0, exp * 1000 - Date.now()),
  });
};

export const clearAuthCookie = (res) => {
  res.clearCookie(env.COOKIE_NAME, baseCookieOptions());
};

// Reads the JWT from the auth cookie, or from "Authorization: Bearer"
// (useful for API clients such as Hoppscotch).
export const extractToken = (req) => {
  const fromCookie = req.cookies?.[env.COOKIE_NAME];
  if (fromCookie) return fromCookie;

  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();

  return null;
};
