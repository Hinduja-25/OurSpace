import { Server } from "socket.io";
import { env } from "../config/env.js";
import { allowRequest, socketAuth } from "./socketAuth.js";
import { registerBoardHandlers } from "./boardHandlers.js";
import { setIo } from "./bridge.js";
import { initNotificationSocket } from "./notifications.js";

// Attaches Socket.IO to the HTTP server. Designed for a single instance; to
// run several, add @socket.io/redis-adapter here and move the op cache and
// presence maps to Redis.
export const initRealtime = (httpServer) => {
  const io = new Server(httpServer, {
    cors: { origin: env.clientOrigins, credentials: true },
    allowRequest,
    maxHttpBufferSize: 2 * 1024 * 1024,
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });

  io.use(socketAuth);
  io.on("connection", (socket) => registerBoardHandlers(io, socket));

  // Per-user notification delivery, on its own namespace.
  initNotificationSocket(io);

  setIo(io);
  return io;
};
