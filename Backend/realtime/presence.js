// Who is connected to each board right now. Ephemeral and in-memory: it is
// never written to the database. One entry per socket, so a user with two tabs
// appears twice (clients group them by userId).

const boards = new Map(); // boardId -> Map(socketId -> member)

export const roomOf = (boardId) => `board:${boardId}`;

export const addMember = (boardId, member) => {
  if (!boards.has(boardId)) boards.set(boardId, new Map());
  boards.get(boardId).set(member.socketId, { ...member, joinedAt: Date.now() });
};

export const removeMember = (boardId, socketId) => {
  const members = boards.get(boardId);
  if (!members) return null;

  const member = members.get(socketId) ?? null;
  members.delete(socketId);
  if (members.size === 0) boards.delete(boardId);
  return member;
};

export const updateMember = (boardId, socketId, patch) => {
  const member = boards.get(boardId)?.get(socketId);
  if (member) Object.assign(member, patch);
};

export const getMember = (boardId, socketId) => boards.get(boardId)?.get(socketId) ?? null;

export const listMembers = (boardId) =>
  [...(boards.get(boardId)?.values() ?? [])].map(({ socketId, userId, name, role }) => ({ socketId, userId, name, role }));

export const clearBoard = (boardId) => boards.delete(boardId);
