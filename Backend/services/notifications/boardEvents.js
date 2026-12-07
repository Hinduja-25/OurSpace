import BoardMember from "../../models/boardMember.js";
import BoardInvitation from "../../models/boardInvitation.js";
import AccessRequest from "../../models/accessRequest.js";
import { ACTION_KINDS, NOTIFICATION_TYPES as T } from "../../shared/notifications.js";
import { idString } from "../../utils/ids.js";
import { findUnread, notify, retract, setActionStatus } from "./notificationService.js";

// Turns board events into notifications: who is told, with which
// de-duplication key. Controllers call these after the change is saved.
//
// Only membership-level events notify. Canvas edits, presence and socket
// reconnects never do.

const id = idString;

const boardRef = (board) => ({ _id: board._id, title: board.title });

// The owner and every collaborator, minus the given user IDs.
const boardAudience = async (board, exclude = []) => {
  const skip = new Set(exclude.map(id));
  const members = await BoardMember.find({ boardId: board._id }).select("userId").lean();
  return [id(board.ownerId), ...members.map((m) => id(m.userId))].filter((userId) => !skip.has(userId));
};

// --- Invitations by email --------------------------------------------------

export const invitationSent = ({ invitation, board, actor }) =>
  notify({
    recipients: [invitation.inviteeId],
    type: T.INVITATION_RECEIVED,
    board: boardRef(board),
    actor,
    data: { role: invitation.role },
    action: { kind: ACTION_KINDS.INVITATION, refId: invitation._id },
    dedupeKey: `invitation:${id(invitation)}`,
  });

export const invitationCancelled = ({ invitation }) =>
  setActionStatus(ACTION_KINDS.INVITATION, invitation._id, "cancelled");

// `joined` is false when an existing collaborator accepted (e.g. to get a
// higher role): nobody else needs to hear that they joined.
export const invitationAnswered = async ({ invitation, board, invitee, accepted, role, joined = accepted }) => {
  await setActionStatus(ACTION_KINDS.INVITATION, invitation._id, accepted ? "accepted" : "declined");

  await notify({
    recipients: [invitation.invitedBy],
    type: accepted ? T.INVITATION_ACCEPTED : T.INVITATION_DECLINED,
    board: boardRef(board),
    actor: invitee,
    data: { role: role ?? invitation.role },
    dedupeKey: `invitation:${id(invitation)}:answer`,
  });

  // Whoever sent the invitation already heard about it above.
  if (accepted && joined) {
    await collaboratorJoined({ board, user: invitee, role, exclude: [invitation.invitedBy] });
  }
};

// --- New collaborators -----------------------------------------------------

export const collaboratorJoined = async ({ board, user, role, exclude = [] }) =>
  notify({
    recipients: await boardAudience(board, [user, ...exclude]),
    type: T.COLLABORATOR_JOINED,
    board: boardRef(board),
    actor: user,
    data: { role },
    dedupeKey: `joined:${id(board)}:${id(user)}`,
  });

// --- Access requests -------------------------------------------------------

export const accessRequested = ({ request, board, requester }) =>
  notify({
    recipients: [board.ownerId],
    type: T.ACCESS_REQUESTED,
    board: boardRef(board),
    actor: requester,
    data: { role: request.role, ...(request.message ? { message: request.message } : {}) },
    action: { kind: ACTION_KINDS.ACCESS_REQUEST, refId: request._id },
    dedupeKey: `access:${id(request)}`,
  });

export const accessDecided = async ({ request, board, owner, approved, role, requester, joined = approved }) => {
  await setActionStatus(ACTION_KINDS.ACCESS_REQUEST, request._id, approved ? "approved" : "rejected");

  await notify({
    recipients: [request.requesterId],
    type: approved ? T.ACCESS_APPROVED : T.ACCESS_REJECTED,
    board: boardRef(board),
    actor: owner,
    data: approved ? { role } : {},
    dedupeKey: `access:${id(request)}:decision`,
  });

  // The owner approved it, so only the other collaborators are told.
  if (approved && joined) {
    await collaboratorJoined({ board, user: requester, role, exclude: [owner] });
  }
};

/**
 * Someone became a collaborator another way (for example through a link):
 * open invitations and access requests for them on this board are closed.
 */
export const closeOpenRequests = async ({ board, userId, except = {} }) => {
  const invitations = await BoardInvitation.find({
    boardId: board._id,
    inviteeId: userId,
    status: "pending",
    ...(except.invitationId ? { _id: { $ne: except.invitationId } } : {}),
  }).select("_id");
  const requests = await AccessRequest.find({
    boardId: board._id,
    requesterId: userId,
    status: "pending",
    ...(except.requestId ? { _id: { $ne: except.requestId } } : {}),
  }).select("_id");

  if (invitations.length) {
    await BoardInvitation.updateMany(
      { _id: { $in: invitations.map((i) => i._id) }, status: "pending" },
      { $set: { status: "cancelled", respondedAt: new Date() } }
    );
  }
  if (requests.length) {
    await AccessRequest.updateMany(
      { _id: { $in: requests.map((r) => r._id) }, status: "pending" },
      { $set: { status: "cancelled", decidedAt: new Date() } }
    );
  }

  await Promise.all([
    ...invitations.map((i) => setActionStatus(ACTION_KINDS.INVITATION, i._id, "cancelled")),
    ...requests.map((r) => setActionStatus(ACTION_KINDS.ACCESS_REQUEST, r._id, "cancelled")),
  ]);
};

// --- Changes to an existing collaborator ------------------------------------

/**
 * Role changes are coalesced: while the previous notice is unread it is
 * replaced, and if the role ends up back where it started, the notice is
 * withdrawn altogether.
 */
export const roleChanged = async ({ board, userId, previousRole, role, actor }) => {
  const dedupeKey = `role:${id(board)}`;
  const pending = await findUnread(userId, dedupeKey);
  const originalRole = pending?.data?.previousRole ?? previousRole;

  if (originalRole === role) {
    await retract(userId, dedupeKey);
    return;
  }

  await notify({
    recipients: [userId],
    type: T.ROLE_CHANGED,
    board: boardRef(board),
    actor,
    data: { role, previousRole: originalRole },
    dedupeKey,
  });
};

export const memberRemoved = async ({ board, userId, actor }) => {
  await retract(userId, `role:${id(board)}`); // no longer relevant
  await notify({
    recipients: [userId],
    type: T.MEMBER_REMOVED,
    board: boardRef(board),
    actor,
    dedupeKey: `removed:${id(board)}`,
  });
};

// --- Board deletion --------------------------------------------------------

/**
 * Call before the memberships are deleted: collects the collaborators, then
 * returns a function that sends the notices once the board is gone.
 */
export const prepareBoardDeleted = async ({ board, actor }) => {
  const recipients = await boardAudience(board, [actor]);
  const invitations = await BoardInvitation.find({ boardId: board._id, status: "pending" }).select("_id").lean();
  const requests = await AccessRequest.find({ boardId: board._id, status: "pending" }).select("_id").lean();

  return async () => {
    await notify({
      recipients,
      type: T.BOARD_DELETED,
      board: boardRef(board),
      actor,
      dedupeKey: `deleted:${id(board)}`,
    });
    await Promise.all([
      ...invitations.map((i) => setActionStatus(ACTION_KINDS.INVITATION, i._id, "cancelled")),
      ...requests.map((r) => setActionStatus(ACTION_KINDS.ACCESS_REQUEST, r._id, "cancelled")),
    ]);
  };
};
