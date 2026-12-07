import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { env } from "../config/env.js";

const limiter = ({ windowMs, limit, message, perUser = false }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => env.isTest,
    // Authenticated limits are per user; others are per IP address.
    keyGenerator: perUser
      ? (req) => req.user?.id ?? ipKeyGenerator(req.ip)
      : (req) => ipKeyGenerator(req.ip),
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        code: "RATE_LIMITED",
        message,
      });
    },
  });

export const authLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Too many attempts. Please wait a few minutes and try again.",
});

export const apiLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 1500,
  message: "Too many requests. Please slow down.",
});

export const inviteLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  perUser: true,
  message: "Too many invitation attempts. Please wait a few minutes.",
});

// Accepting, declining, approving and rejecting.
export const answerLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  perUser: true,
  message: "Too many requests. Please wait a few minutes.",
});

export const aiLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 10,
  perUser: true,
  message: "Too many AI requests. Please wait a minute and try again.",
});
