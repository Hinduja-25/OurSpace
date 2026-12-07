import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import authRoutes from "./routes/authRoutes.js";
import boardRoutes from "./routes/boardRoutes.js";
import inviteRoutes from "./routes/inviteRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import { originCheck } from "./middlewares/originCheck.js";
import { apiLimiter } from "./middlewares/rateLimits.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";

// Builds the Express app without starting a server or connecting to MongoDB,
// so tests can drive it directly with Supertest.
export const createApp = () => {
  const app = express();

  if (env.isProduction) {
    // Behind one reverse proxy (Render, Railway, Nginx): trust its X-Forwarded-* headers.
    app.set("trust proxy", 1);
  }

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || env.clientOrigins.includes(origin)),
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ success: true, status: "ok" });
  });

  app.use("/api", apiLimiter, originCheck);
  app.use("/api/auth", authRoutes);
  app.use("/api/boards", boardRoutes);
  app.use("/api/invites", inviteRoutes);
  app.use("/api/ai", aiRoutes);

  app.use("/api", notFoundHandler);
  app.use(errorHandler);

  return app;
};

export default createApp;
