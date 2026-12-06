import { api } from "./client.js";

const data = (promise) => promise.then((response) => response.data);

export const authApi = {
  me: () => data(api.get("/auth/me", { skipAuthRedirect: true })),
  login: (body) => data(api.post("/auth/login", body, { skipAuthRedirect: true })),
  register: (body) => data(api.post("/auth/register", body, { skipAuthRedirect: true })),
  logout: () => data(api.post("/auth/logout")),
};

export const boardsApi = {
  list: (params) => data(api.get("/boards", { params })),
  create: (title) => data(api.post("/boards", title ? { title } : {})),
  get: (id) => data(api.get(`/boards/${id}`)),
  rename: (id, title) => data(api.patch(`/boards/${id}`, { title })),
  remove: (id) => data(api.delete(`/boards/${id}`)),
  leave: (id, userId) => data(api.delete(`/boards/${id}/members/${userId}`)),
  applyOperations: (id, ops) => data(api.post(`/boards/${id}/operations`, { ops })),
};

export const invitesApi = {
  preview: (token) => data(api.get(`/invites/${token}`)),
  accept: (token) => data(api.post(`/invites/${token}/accept`)),
};
