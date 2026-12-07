import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import authRoutes from "./routes/authRoutes.js";
import boardRoutes from "./routes/boardRoutes.js";
import inviteRoutes from "./routes/inviteRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import { accessRequestRoutes, invitationRoutes, notificationRoutes } from "./routes/notificationRoutes.js";
import { originCheck } from "./middlewares/originCheck.js";
import { apiLimiter } from "./middlewares/rateLimits.js";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler.js";

// Serves the built frontend (Frontend/dist) from the same origin as the API,
// so the auth cookie stays first-party. Unknown paths get index.html and the
// client-side router takes over.
export const serveClient = (app, dist) => {
  const index = path.join(dist, "index.html");
  if (!fs.existsSync(index)) {
    console.warn(`Frontend build not found at ${dist}; run "npm run build" in Frontend.`);
    return;
  }

  // File names under assets/ contain a content hash, so they never change.
  app.use("/assets", express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use("/assets", (_req, res) => res.status(404).end()); // never index.html for a missing file
  app.use(express.static(dist, { index: false, maxAge: "1h" }));

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/socket.io")) return next();
    res.set("Cache-Control", "no-cache");
    res.sendFile(index);
  });
};

// Builds the Express app without starting a server or connecting to MongoDB,
// so tests can drive it directly with Supertest.
export const createApp = () => {
  const app = express();

  if (env.isProduction) {
    // Behind reverse proxies (Render, Railway, Nginx, and Vercel when it
    // proxies /api): trust that many hops of X-Forwarded-* headers.
    app.set("trust proxy", env.TRUST_PROXY);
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
  app.use("/api/notifications", notificationRoutes);
  app.use("/api/invitations", invitationRoutes);
  app.use("/api/access-requests", accessRequestRoutes);

  app.use("/api", notFoundHandler);

  if (env.clientDist) serveClient(app, env.clientDist);

  app.use(errorHandler);

  return app;
};

export default createApp;
