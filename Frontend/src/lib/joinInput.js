const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;
const BOARD_ID = /^[a-f0-9]{24}$/i;

// Understands what a user pastes into "Join a board": an invitation link,
// an invitation code, a board link or a board ID.
export const parseJoinInput = (raw) => {
  const value = (raw ?? "").trim();
  if (!value) return null;

  const inviteLink = value.match(/\/join\/([A-Za-z0-9_-]{20,100})(?:[/?#]|$)/);
  if (inviteLink) return { type: "invite", token: inviteLink[1] };

  const boardLink = value.match(/\/b\/([a-f0-9]{24})(?:[/?#]|$)/i);
  if (boardLink) return { type: "board", id: boardLink[1] };

  // A board ID is also a valid token pattern, so test it first.
  if (BOARD_ID.test(value)) return { type: "board", id: value };
  if (TOKEN.test(value)) return { type: "invite", token: value };

  return null;
};
