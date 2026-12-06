import mongoose from "mongoose";
import { MEMBER_ROLES } from "./boardMember.js";

// Invitation links. Only a SHA-256 hash of the token is stored,
// so a database leak does not reveal usable invitation links.
const inviteSchema = new mongoose.Schema(
  {
    boardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Board",
      required: true,
      index: true,
    },

    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },

    role: {
      type: String,
      enum: MEMBER_ROLES,
      required: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    uses: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

inviteSchema.methods.isActive = function isActive(now = new Date()) {
  return !this.revokedAt && this.expiresAt > now;
};

export const serializeInvite = (invite) => ({
  id: invite._id.toString(),
  role: invite.role,
  expiresAt: invite.expiresAt,
  revokedAt: invite.revokedAt,
  uses: invite.uses,
  createdAt: invite.createdAt,
  active: invite.isActive(),
});

const Invite = mongoose.model("Invite", inviteSchema);

export default Invite;
