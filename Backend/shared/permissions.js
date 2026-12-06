// Role-based access matrix shared by backend enforcement and frontend UI.
// The backend is the source of truth: the frontend only uses this to hide controls.

export const ROLES = Object.freeze(["owner", "editor", "viewer"]);

export const PERMISSIONS = Object.freeze({
  view: ["owner", "editor", "viewer"],
  editElements: ["owner", "editor"], // create, modify, delete objects
  useAI: ["owner", "editor"],
  explainWithAI: ["owner", "editor", "viewer"],
  invite: ["owner"],
  managePermissions: ["owner"],
  rename: ["owner"],
  deleteBoard: ["owner"],
});

export const can = (role, action) => Boolean(PERMISSIONS[action]?.includes(role));

const RANK = { viewer: 1, editor: 2, owner: 3 };
export const roleRank = (role) => RANK[role] ?? 0;
