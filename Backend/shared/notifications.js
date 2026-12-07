// Notification types and their wording, shared by the backend (and future
// email or push channels) and the frontend bell. Dependency-free.

export const NOTIFICATION_TYPES = Object.freeze({
  INVITATION_RECEIVED: "invitation.received", // to the invited user (Accept / Decline)
  INVITATION_ACCEPTED: "invitation.accepted", // to whoever sent it
  INVITATION_DECLINED: "invitation.declined", // to whoever sent it
  COLLABORATOR_JOINED: "collaborator.joined", // to the owner and the other collaborators
  ACCESS_REQUESTED: "access.requested", // to the owner (Approve / Reject)
  ACCESS_APPROVED: "access.approved", // to the requester
  ACCESS_REJECTED: "access.rejected", // to the requester
  ROLE_CHANGED: "role.changed", // to the collaborator whose role changed
  MEMBER_REMOVED: "member.removed", // to the removed collaborator
  BOARD_DELETED: "board.deleted", // to every collaborator of a deleted board
});

export const NOTIFICATION_TYPE_LIST = Object.freeze(Object.values(NOTIFICATION_TYPES));

// Notifications that carry something to accept or decide.
export const ACTION_KINDS = Object.freeze({ INVITATION: "invitation", ACCESS_REQUEST: "accessRequest" });

// pending: waiting for the recipient; the rest are final.
export const ACTION_STATUSES = Object.freeze(["pending", "accepted", "declined", "approved", "rejected", "cancelled"]);

// Types whose board can no longer be opened by the recipient.
const NO_BOARD_LINK = new Set([
  NOTIFICATION_TYPES.INVITATION_RECEIVED, // opens only after accepting
  NOTIFICATION_TYPES.ACCESS_REJECTED,
  NOTIFICATION_TYPES.MEMBER_REMOVED,
  NOTIFICATION_TYPES.BOARD_DELETED,
]);

const roleText = (role) => (role === "editor" ? "an editor" : role === "viewer" ? "a viewer" : "a collaborator");
const ability = (role) => (role === "editor" ? "edit" : "view");
const quoted = (title) => `"${title || "Untitled board"}"`;

/**
 * Plain-text title and body for a notification, e.g. for the bell, an email
 * subject or a push message. `n` is a serialized notification.
 */
export const describeNotification = (n) => {
  const actor = n.actor?.name || "Someone";
  const board = quoted(n.data?.boardTitle);
  const role = n.data?.role;
  const T = NOTIFICATION_TYPES;

  switch (n.type) {
    case T.INVITATION_RECEIVED:
      return { title: `${actor} invited you to ${board}`, body: `Join as ${roleText(role)}.` };
    case T.INVITATION_ACCEPTED:
      return { title: `${actor} accepted your invitation`, body: `They joined ${board} as ${roleText(role)}.` };
    case T.INVITATION_DECLINED:
      return { title: `${actor} declined your invitation`, body: `They did not join ${board}.` };
    case T.COLLABORATOR_JOINED:
      return { title: `${actor} joined ${board}`, body: `As ${roleText(role)}.` };
    case T.ACCESS_REQUESTED:
      return {
        title: `${actor} asked for access to ${board}`,
        body: n.data?.message ? `"${n.data.message}"` : `Wants to ${ability(role)} the board.`,
      };
    case T.ACCESS_APPROVED:
      return { title: `Your request for ${board} was approved`, body: `You can now ${ability(role)} it.` };
    case T.ACCESS_REJECTED:
      return { title: `Your request for ${board} was declined`, body: "The owner did not grant access." };
    case T.ROLE_CHANGED:
      return { title: `You can now ${ability(role)} ${board}`, body: `${actor} changed your role to ${role}.` };
    case T.MEMBER_REMOVED:
      return { title: `You were removed from ${board}`, body: `${actor} removed your access.` };
    case T.BOARD_DELETED:
      return { title: `${board} was deleted`, body: `${actor} deleted the board.` };
    default:
      return { title: "Notification", body: "" };
  }
};

// Where clicking the notification should go, or null.
export const notificationLink = (n) => {
  if (!n.boardId) return null;
  const acceptedInvitation = n.type === NOTIFICATION_TYPES.INVITATION_RECEIVED && n.action?.status === "accepted";
  return acceptedInvitation || !NO_BOARD_LINK.has(n.type) ? `/b/${n.boardId}` : null;
};
