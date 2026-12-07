import mongoose from "mongoose";
import { MEMBER_ROLES } from "./boardMember.js";

export const INVITATION_STATUSES = ["pending", "accepted", "declined", "cancelled"];

// An invitation sent by the owner to a registered user's email address. The
// user becomes a collaborator only after accepting. (Invitation *links* are
// the separate Invite model.)
const boardInvitationSchema = new mongoose.Schema(
  {
    boardId: { type: mongoose.Schema.Types.ObjectId, ref: "Board", required: true },
    inviteeId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: MEMBER_ROLES, required: true },
    status: { type: String, enum: INVITATION_STATUSES, default: "pending" },
    respondedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// At most one open invitation per user and board.
boardInvitationSchema.index(
  { boardId: 1, inviteeId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
boardInvitationSchema.index({ boardId: 1, status: 1 });
boardInvitationSchema.index({ inviteeId: 1, status: 1 });

export const serializeInvitation = (invitation) => ({
  id: invitation._id.toString(),
  boardId: invitation.boardId.toString(),
  role: invitation.role,
  status: invitation.status,
  createdAt: invitation.createdAt,
  invitee:
    invitation.inviteeId && invitation.inviteeId.name
      ? { id: invitation.inviteeId._id.toString(), name: invitation.inviteeId.name, email: invitation.inviteeId.email }
      : { id: invitation.inviteeId?.toString() },
});

const BoardInvitation = mongoose.model("BoardInvitation", boardInvitationSchema);

export default BoardInvitation;
