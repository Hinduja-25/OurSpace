import crypto from "node:crypto";
import Board from "../models/board.js";
import BoardMember from "../models/boardMember.js";
import Invite, { serializeInvite } from "../models/invite.js";
import { env } from "../config/env.js";
import { roleRank } from "../shared/permissions.js";
import { INVITE_EXPIRY } from "../validation/board.js";
import { AppError, notFound } from "../utils/AppError.js";
import { updateMemberAccess } from "../realtime/bridge.js";

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Finds an invitation by its plaintext token and checks it can still be used.
const findUsableInvite = async (token) => {
  const invite = await Invite.findOne({ tokenHash: hashToken(token) });

  if (!invite) {
    throw notFound("This invitation link is invalid");
  }

  if (invite.revokedAt) {
    throw new AppError(410, "This invitation link has been revoked", "INVITE_REVOKED");
  }

  if (invite.expiresAt <= new Date()) {
    throw new AppError(410, "This invitation link has expired", "INVITE_EXPIRED");
  }

  const board = await Board.findById(invite.boardId).populate("ownerId", "name");

  if (!board) {
    throw notFound("The board for this invitation no longer exists");
  }

  return { invite, board };
};

const currentRole = async (board, userId) => {
  if (board.ownerId._id.toString() === userId) return "owner";
  const membership = await BoardMember.findOne({ boardId: board._id, userId }).select("role").lean();
  return membership?.role ?? null;
};

// POST /api/boards/:id/invites { role, expiresIn } — owner only.
// The plaintext token is returned once; only its hash is stored.
export const createInvite = async (req, res) => {
  const { role, expiresIn } = req.body;
  const token = crypto.randomBytes(32).toString("base64url");

  const invite = await Invite.create({
    boardId: req.board._id,
    tokenHash: hashToken(token),
    role,
    createdBy: req.user.id,
    expiresAt: new Date(Date.now() + INVITE_EXPIRY[expiresIn]),
  });

  res.status(201).json({
    success: true,
    message: "Invitation link created",
    invite: serializeInvite(invite),
    token,
    link: `${env.clientOrigins[0]}/join/${token}`,
  });
};

// GET /api/boards/:id/invites — owner only.
export const listInvites = async (req, res) => {
  const invites = await Invite.find({ boardId: req.board._id }).sort({ createdAt: -1 }).limit(50);
  res.status(200).json({ success: true, invites: invites.map(serializeInvite) });
};

// DELETE /api/boards/:id/invites/:inviteId — owner only.
export const revokeInvite = async (req, res) => {
  const invite = await Invite.findOneAndUpdate(
    { _id: req.valid.params.inviteId, boardId: req.board._id },
    { $set: { revokedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!invite) {
    throw notFound("Invitation not found");
  }

  res.status(200).json({ success: true, message: "Invitation revoked", invite: serializeInvite(invite) });
};

// GET /api/invites/:token — what the invitation grants, before accepting.
export const previewInvite = async (req, res) => {
  const { invite, board } = await findUsableInvite(req.valid.params.token);

  res.status(200).json({
    success: true,
    invite: {
      boardId: board._id.toString(),
      boardTitle: board.title,
      ownerName: board.ownerId.name,
      role: invite.role,
      expiresAt: invite.expiresAt,
      currentRole: await currentRole(board, req.user.id),
    },
  });
};

// POST /api/invites/:token/accept — joins the board. Never downgrades an
// existing role, and is a no-op for the owner.
export const acceptInvite = async (req, res) => {
  const { invite, board } = await findUsableInvite(req.valid.params.token);
  const userId = req.user.id;
  const existingRole = await currentRole(board, userId);

  let role = existingRole;

  if (existingRole === null) {
    await BoardMember.updateOne(
      { boardId: board._id, userId },
      { $setOnInsert: { role: invite.role, addedBy: invite.createdBy } },
      { upsert: true }
    );
    role = invite.role;
  } else if (existingRole !== "owner" && roleRank(invite.role) > roleRank(existingRole)) {
    await BoardMember.updateOne({ boardId: board._id, userId }, { $set: { role: invite.role } });
    role = invite.role;
    await updateMemberAccess(board._id.toString(), userId, role);
  }

  if (existingRole !== "owner") {
    await Invite.updateOne({ _id: invite._id }, { $inc: { uses: 1 } });
  }

  res.status(200).json({
    success: true,
    message: existingRole === role ? "You already have access to this board" : "You joined the board",
    boardId: board._id.toString(),
    role,
  });
};
