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
  prepareImport: (id, file) => data(api.post(`/boards/${id}/import`, { file })),
};

// The server may try two models and repair one bad answer (up to about
// 150 s in the worst case), so AI requests get a much longer timeout.
const AI_TIMEOUT_MS = 180_000;

export const aiApi = {
  status: () => data(api.get("/ai/status")),
  run: (boardId, task, body, { signal } = {}) =>
    data(api.post(`/boards/${boardId}/ai/${task}`, body, { signal, timeout: AI_TIMEOUT_MS })),
};

export const membersApi = {
  list: (boardId) => data(api.get(`/boards/${boardId}/members`)),
  add: (boardId, email, role) => data(api.post(`/boards/${boardId}/members`, { email, role })),
  setRole: (boardId, userId, role) => data(api.patch(`/boards/${boardId}/members/${userId}`, { role })),
  remove: (boardId, userId) => data(api.delete(`/boards/${boardId}/members/${userId}`)),
};

export const invitesApi = {
  preview: (token) => data(api.get(`/invites/${token}`)),
  accept: (token) => data(api.post(`/invites/${token}/accept`)),
  list: (boardId) => data(api.get(`/boards/${boardId}/invites`)),
  create: (boardId, role, expiresIn) => data(api.post(`/boards/${boardId}/invites`, { role, expiresIn })),
  revoke: (boardId, inviteId) => data(api.delete(`/boards/${boardId}/invites/${inviteId}`)),
};
