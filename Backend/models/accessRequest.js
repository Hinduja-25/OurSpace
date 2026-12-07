import mongoose from "mongoose";
import { MEMBER_ROLES } from "./boardMember.js";

export const ACCESS_REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"];

// A request by a signed-in user, who has no access, to join a private board.
// Only the board owner can approve or reject it.
const accessRequestSchema = new mongoose.Schema(
  {
    boardId: { type: mongoose.Schema.Types.ObjectId, ref: "Board", required: true },
    requesterId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: MEMBER_ROLES, default: "viewer" },
    message: { type: String, default: "", maxlength: 300 },
    status: { type: String, enum: ACCESS_REQUEST_STATUSES, default: "pending" },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// At most one open request per user and board.
accessRequestSchema.index(
  { boardId: 1, requesterId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
accessRequestSchema.index({ boardId: 1, status: 1 });
accessRequestSchema.index({ requesterId: 1, boardId: 1, createdAt: -1 });

export const serializeAccessRequest = (request) => ({
  id: request._id.toString(),
  boardId: request.boardId.toString(),
  role: request.role,
  message: request.message,
  status: request.status,
  createdAt: request.createdAt,
  decidedAt: request.decidedAt,
  requester:
    request.requesterId && request.requesterId.name
      ? { id: request.requesterId._id.toString(), name: request.requesterId.name, email: request.requesterId.email }
      : { id: request.requesterId?.toString() },
});

const AccessRequest = mongoose.model("AccessRequest", accessRequestSchema);

export default AccessRequest;
