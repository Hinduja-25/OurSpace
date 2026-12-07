import { api } from "./client.js";

const data = (promise) => promise.then((response) => response.data);

export const authApi = {
  me: () => data(api.get("/auth/me", { skipAuthRedirect: true })),
  login: (body) => data(api.post("/auth/login", body, { skipAuthRedirect: true })),
  register: (body) => data(api.post("/auth/register", body, { skipAuthRedirect: true })),
  logout: () => data(api.post("/auth/logout")),
  // For connecting Socket.IO to the API's own origin (see realtime/socketUrl.js).
  socketTicket: () => data(api.post("/auth/socket-ticket")),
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
  setRole: (boardId, userId, role) => data(api.patch(`/boards/${boardId}/members/${userId}`, { role })),
  remove: (boardId, userId) => data(api.delete(`/boards/${boardId}/members/${userId}`)),
};

// Email invitations: the invitee joins after accepting.
export const invitationsApi = {
  send: (boardId, email, role) => data(api.post(`/boards/${boardId}/invitations`, { email, role })),
  list: (boardId) => data(api.get(`/boards/${boardId}/invitations`)),
  cancel: (boardId, invitationId) => data(api.delete(`/boards/${boardId}/invitations/${invitationId}`)),
  accept: (invitationId) => data(api.post(`/invitations/${invitationId}/accept`)),
  decline: (invitationId) => data(api.post(`/invitations/${invitationId}/decline`)),
};

// Requests to join a private board; the owner approves or rejects them.
export const accessRequestsApi = {
  mine: (boardId) => data(api.get(`/boards/${boardId}/access-requests/mine`)),
  request: (boardId, body) => data(api.post(`/boards/${boardId}/access-requests`, body)),
  withdraw: (boardId) => data(api.delete(`/boards/${boardId}/access-requests/mine`)),
  list: (boardId) => data(api.get(`/boards/${boardId}/access-requests`)),
  approve: (requestId, role) => data(api.post(`/access-requests/${requestId}/approve`, role ? { role } : {})),
  reject: (requestId) => data(api.post(`/access-requests/${requestId}/reject`)),
};

export const notificationsApi = {
  list: ({ limit, cursor } = {}) => data(api.get("/notifications", { params: { limit, cursor } })),
  setRead: (id, read = true) => data(api.patch(`/notifications/${id}/read`, { read })),
  readAll: () => data(api.post("/notifications/read-all")),
  remove: (id) => data(api.delete(`/notifications/${id}`)),
};

export const invitesApi = {
  preview: (token) => data(api.get(`/invites/${token}`)),
  accept: (token) => data(api.post(`/invites/${token}/accept`)),
  list: (boardId) => data(api.get(`/boards/${boardId}/invites`)),
  create: (boardId, role, expiresIn) => data(api.post(`/boards/${boardId}/invites`, { role, expiresIn })),
  revoke: (boardId, inviteId) => data(api.delete(`/boards/${boardId}/invites/${inviteId}`)),
};
