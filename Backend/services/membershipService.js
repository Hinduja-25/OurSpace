import BoardMember from "../models/boardMember.js";
import { roleRank } from "../shared/permissions.js";
import { idString } from "../utils/ids.js";
import { updateMemberAccess } from "../realtime/bridge.js";

// The user's role on the board: "owner", "editor", "viewer" or null.
// Works with a populated ownerId too.
export const roleOnBoard = async (board, userId) => {
  if (idString(board.ownerId) === idString(userId)) return "owner";
  const membership = await BoardMember.findOne({ boardId: board._id, userId }).select("role").lean();
  return membership?.role ?? null;
};

/**
 * Gives a user access to a board with at least `role`. Never downgrades an
 * existing role and never touches the owner. Connected sessions are updated.
 *
 * Returns { previousRole, role, joined } where joined is true only when the
 * user was not a collaborator before.
 */
export const grantMembership = async ({ board, userId, role, addedBy }, retried = false) => {
  const previousRole = await roleOnBoard(board, userId);

  if (previousRole === "owner") {
    return { previousRole, role: "owner", joined: false };
  }

  if (previousRole === null) {
    try {
      const result = await BoardMember.updateOne(
        { boardId: board._id, userId },
        { $setOnInsert: { role, addedBy } },
        { upsert: true }
      );
      if (result.upsertedCount === 1) {
        return { previousRole, role, joined: true };
      }
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    // Joined at the same moment by another request: treat as an existing member.
    if (!retried) return grantMembership({ board, userId, role, addedBy }, true);
  }

  if (previousRole && roleRank(role) > roleRank(previousRole)) {
    await BoardMember.updateOne({ boardId: board._id, userId }, { $set: { role } });
    await updateMemberAccess(idString(board), idString(userId), role);
    return { previousRole, role, joined: false };
  }

  return { previousRole, role: previousRole ?? role, joined: false };
};
