import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { unauthorized } from "./AppError.js";

export const signToken = (userId) =>
  jwt.sign({ id: userId.toString() }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
  });

// Returns the user ID from a token, or throws a 401 AppError.
// Shared by the REST middleware and the Socket.IO handshake.
export const verifyToken = (token) => {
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

  return decoded.id;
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
