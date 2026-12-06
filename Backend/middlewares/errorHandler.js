import { AppError } from "../utils/AppError.js";
import { env } from "../config/env.js";

export const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

// Central error handler. Known errors become clean JSON responses;
// anything unexpected is logged and reported as a generic 500.
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({ success: false, code: "TOO_LARGE", message: "Request is too large" });
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, code: "BAD_JSON", message: "Malformed JSON body" });
  }

  if (err.name === "CastError" || err.name === "ValidationError") {
    return res.status(400).json({ success: false, code: "BAD_REQUEST", message: "Invalid request data" });
  }

  if (err.code === 11000) {
    return res.status(409).json({ success: false, code: "DUPLICATE", message: "This record already exists" });
  }

  if (!env.isTest) {
    console.error(`Unhandled error on ${req.method} ${req.originalUrl}:`, err);
  }

  return res.status(500).json({
    success: false,
    code: "SERVER_ERROR",
    message: "Something went wrong. Please try again.",
  });
};
