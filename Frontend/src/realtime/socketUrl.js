// Same origin by default (the Vite dev server proxies /socket.io). If the API
// lives on another origin, connect there. Every namespace (board and
// notifications) uses this origin, so the browser shares one connection.
export const socketUrl = () => {
  const apiUrl = import.meta.env.VITE_API_URL;
  return apiUrl && /^https?:\/\//.test(apiUrl) ? new URL(apiUrl).origin : undefined;
};
