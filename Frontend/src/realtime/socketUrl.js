import { authApi } from "../api/endpoints.js";
import { errorStatus } from "../api/client.js";

// Where Socket.IO connects. Every namespace (board and notifications) uses
// the same origin, so the browser shares one connection.
//
// - Default: the app's own origin (the Vite dev server proxies /socket.io;
//   in a single-server deployment Express serves both).
// - VITE_SOCKET_URL: the API server's origin, when the app is hosted
//   elsewhere (e.g. on Vercel, which proxies /api but not WebSockets).
const separateOrigin = () => {
  const url = import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL;
  return url && /^https?:\/\//.test(url) ? new URL(url).origin : undefined;
};

export const socketUrl = () => separateOrigin();

// On another origin the session cookie is not sent, so each connection
// attempt first fetches a short-lived ticket through the /api proxy.
// Only WebSockets are used there: long-polling would need the cookie too.
const ticketAuth = (callback) => {
  authApi
    .socketTicket()
    .then(({ token }) => callback({ token }))
    .catch((error) => {
      // 401 means the session is over (the API client already signs out);
      // anything else is temporary and the connection is retried.
      callback(errorStatus(error) === 401 ? {} : { ticketUnavailable: true });
    });
};

export const socketOptions = (options = {}) =>
  separateOrigin()
    ? { ...options, withCredentials: true, transports: ["websocket"], auth: ticketAuth }
    : { ...options, withCredentials: true };

// connect_error code meaning "try again shortly", not "signed out".
export const RETRY_CODE = "RETRY";
