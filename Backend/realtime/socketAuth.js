import jwt from "jsonwebtoken";
import { parseCookie } from "cookie";
import User from "../models/user.js";
import { env } from "../config/env.js";
import { verifyToken } from "../utils/token.js";
import { isAllowedOrigin } from "../middlewares/originCheck.js";

const authError = (code, message) => {
  const error = new Error(message);
  error.data = { code };
  return error;
};

// Rejects WebSocket handshakes from foreign origins (cross-site WebSocket
// hijacking). Clients without an Origin header (non-browser) are allowed;
// they still need a valid token.
export const allowRequest = (req, callback) => {
  const origin = req.headers.origin;
  callback(null, !origin || isAllowedOrigin(origin, req.headers.host));
};

// Authenticates every connection with the same JWT as the REST API:
// the httpOnly cookie for browsers, or `auth: { token }` for other clients.
export const socketAuth = async (socket, next) => {
  try {
    const cookies = parseCookie(socket.handshake.headers.cookie ?? "");
    const token = cookies[env.COOKIE_NAME] ?? socket.handshake.auth?.token;

    if (!token || typeof token !== "string") {
      return next(authError("UNAUTHORIZED", "Authentication required"));
    }

    const userId = verifyToken(token);
    const user = await User.findById(userId).select("name").lean();

    if (!user) {
      return next(authError("INVALID_TOKEN", "This account no longer exists"));
    }

    socket.data.user = { id: user._id.toString(), name: user.name };
    // Remembered so a long-lived connection stops working when the session expires.
    socket.data.tokenExpiresAt = (jwt.decode(token)?.exp ?? 0) * 1000;
    return next();
  } catch (error) {
    return next(authError(error.code ?? "UNAUTHORIZED", error.message ?? "Authentication required"));
  }
};
