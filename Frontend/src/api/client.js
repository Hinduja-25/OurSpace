import axios from "axios";

// In development Vite proxies /api to the backend, so requests are same-origin
// and the httpOnly session cookie just works. VITE_API_URL can point elsewhere.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "/api",
  withCredentials: true,
  timeout: 20_000,
});

let unauthorizedHandler = null;

// Called with the error code whenever a request fails with 401.
export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.skipAuthRedirect) {
      unauthorizedHandler?.(error.response.data?.code);
    }
    return Promise.reject(error);
  }
);

// A message that is safe and useful to show the user.
export const errorMessage = (error, fallback = "Something went wrong. Please try again.") => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.request && !error.response) return "Cannot reach the server. Check your connection and try again.";
  return fallback;
};

export const errorCode = (error) => error?.response?.data?.code;
export const errorStatus = (error) => error?.response?.status;
