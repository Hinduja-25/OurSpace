import bcrypt from "bcryptjs";
import User, { serializeUser } from "../models/user.js";
import { env } from "../config/env.js";
import jwt from "jsonwebtoken";
import {
  signToken,
  setAuthCookie,
  clearAuthCookie,
  extractToken,
  signSocketTicket,
  SOCKET_TICKET_TTL_SECONDS,
} from "../utils/token.js";
import { conflict, unauthorized } from "../utils/AppError.js";

const BCRYPT_ROUNDS = 12;

// Compared against when the email is unknown, so login takes the same time
// whether or not an account exists (prevents account enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync("timing-equaliser-password", BCRYPT_ROUNDS);

// Starts a session: sets the httpOnly cookie. Outside production the token is
// also returned in the body so API clients like Hoppscotch can use Bearer auth.
const startSession = (res, user, status, message) => {
  const token = signToken(user._id);
  setAuthCookie(res, token);

  return res.status(status).json({
    success: true,
    message,
    user: serializeUser(user),
    ...(env.isProduction ? {} : { token }),
  });
};

// POST /api/auth/register (body validated by registerSchema)
export const registerUser = async (req, res) => {
  const { name, email, password } = req.body;

  if (await User.exists({ email })) {
    throw conflict("An account with this email already exists");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  let user;
  try {
    user = await User.create({ name, email, passwordHash });
  } catch (error) {
    // Two simultaneous registrations with the same email.
    if (error.code === 11000) throw conflict("An account with this email already exists");
    throw error;
  }

  return startSession(res, user, 201, "Registration successful");
};

// POST /api/auth/login (body validated by loginSchema)
export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select("+passwordHash");
  const isPasswordValid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !isPasswordValid) {
    throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }

  return startSession(res, user, 200, "Login successful");
};

// POST /api/auth/logout
export const logoutUser = (_req, res) => {
  clearAuthCookie(res);
  res.status(200).json({ success: true, message: "Logged out" });
};

// GET /api/auth/me
export const getCurrentUser = (req, res) => {
  res.status(200).json({ success: true, user: req.user });
};

// POST /api/auth/socket-ticket — a 60-second token for opening a Socket.IO
// connection to the API's own origin when the app is served from another
// one (the session cookie only reaches the API through the app's /api proxy).
export const createSocketTicket = (req, res) => {
  const sessionExp = jwt.decode(extractToken(req))?.exp;
  res.set("Cache-Control", "no-store");
  res.status(200).json({
    success: true,
    token: signSocketTicket(req.user.id, sessionExp),
    expiresIn: SOCKET_TICKET_TTL_SECONDS,
  });
};
