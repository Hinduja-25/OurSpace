import Board from "../models/board.js";
import BoardInvitation, { serializeInvitation } from "../models/boardInvitation.js";
import User from "../models/user.js";
import { AppError, badRequest, notFound } from "../utils/AppError.js";
import { grantMembership, roleOnBoard } from "../services/membershipService.js";
import {
  closeOpenRequests,
  invitationAnswered,
  invitationCancelled,
  invitationSent,
} from "../services/notifications/boardEvents.js";

// Email invitations: the owner invites a registered user, who joins only
// after accepting. (Shareable invitation links live in inviteController.)

const closedError = (invitation) =>
  new AppError(409, `This invitation was already ${invitation.status}`, "INVITATION_CLOSED", {
    status: invitation.status,
  });

// POST /api/boards/:id/invitations { email, role } — owner only.
// Inviting someone who already has a pending invitation updates its role and
// reminds them, instead of sending a second one.
export const createInvitation = async (req, res) => {
  const { email, role } = req.body;
  const board = req.board;

  const user = await User.findOne({ email }).select("name email").lean();
  if (!user) {
    throw notFound("No registered user has this email address");
  }

  const existingRole = await roleOnBoard(board, user._id);
  if (existingRole === "owner") {
    throw badRequest("The owner already has full access");
  }
  if (existingRole) {
    throw new AppError(409, `${user.name} is already a collaborator`, "ALREADY_MEMBER");
  }

  const filter = { boardId: board._id, inviteeId: user._id, status: "pending" };
  const update = { $set: { role, invitedBy: req.user.id } };
  let invitation;
  let created = false;

  try {
    invitation = await BoardInvitation.findOneAndUpdate(filter, update, { returnDocument: "after" });
    if (!invitation) {
      invitation = await BoardInvitation.create({ ...filter, role, invitedBy: req.user.id });
      created = true;
    }
  } catch (error) {
    // Two invitations sent at the same moment: the unique index keeps one.
    if (error.code !== 11000) throw error;
    invitation = await BoardInvitation.findOneAndUpdate(filter, update, { returnDocument: "after" });
  }

  await invitationSent({ invitation, board, actor: req.user });

  res.status(created ? 201 : 200).json({
    success: true,
    message: created ? `Invitation sent to ${user.name}` : `Invitation to ${user.name} updated`,
    invitation: serializeInvitation({ ...invitation.toObject(), inviteeId: user }),
  });
};

// GET /api/boards/:id/invitations — owner only: invitations not yet answered.
export const listInvitations = async (req, res) => {
  const invitations = await BoardInvitation.find({ boardId: req.board._id, status: "pending" })
    .populate("inviteeId", "name email")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    invitations: invitations.filter((i) => i.inviteeId).map(serializeInvitation),
  });
};

// DELETE /api/boards/:id/invitations/:invitationId — owner only.
export const cancelInvitation = async (req, res) => {
  const invitation = await BoardInvitation.findOneAndUpdate(
    { _id: req.valid.params.invitationId, boardId: req.board._id, status: "pending" },
    { $set: { status: "cancelled", respondedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!invitation) {
    throw notFound("No pending invitation found");
  }

  await invitationCancelled({ invitation });

  res.status(200).json({ success: true, message: "Invitation cancelled" });
};

// Loads an invitation addressed to the signed-in user. Anyone else gets 404,
// so invitation IDs reveal nothing.
const findOwnInvitation = async (req) => {
  const invitation = await BoardInvitation.findOne({
    _id: req.valid.params.invitationId,
    inviteeId: req.user.id,
  });

  if (!invitation) {
    throw notFound("Invitation not found");
  }
  if (invitation.status !== "pending") {
    throw closedError(invitation);
  }
  return invitation;
};

// Moves the invitation out of "pending" only if nobody else did first
// (two tabs, or the owner cancelling at the same moment).
const closeInvitation = async (invitation, status) => {
  const updated = await BoardInvitation.findOneAndUpdate(
    { _id: invitation._id, status: "pending" },
    { $set: { status, respondedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw closedError(await BoardInvitation.findById(invitation._id).lean());
  }
  return updated;
};

// POST /api/invitations/:invitationId/accept — the invitee joins the board.
export const acceptInvitation = async (req, res) => {
  const invitation = await findOwnInvitation(req);
  const board = await Board.findById(invitation.boardId);

  if (!board) {
    await closeInvitation(invitation, "cancelled");
    await invitationCancelled({ invitation });
    throw notFound("This board no longer exists");
  }

  const accepted = await closeInvitation(invitation, "accepted");
  const { role, joined } = await grantMembership({
    board,
    userId: req.user.id,
    role: accepted.role,
    addedBy: accepted.invitedBy,
  });

  await closeOpenRequests({ board, userId: req.user.id, except: { invitationId: accepted._id } });
  await invitationAnswered({ invitation: accepted, board, invitee: req.user, accepted: true, role, joined });

  res.status(200).json({
    success: true,
    message: `You joined "${board.title}"`,
    boardId: board._id.toString(),
    role,
  });
};

// POST /api/invitations/:invitationId/decline
export const declineInvitation = async (req, res) => {
  const invitation = await findOwnInvitation(req);
  const declined = await closeInvitation(invitation, "declined");
  const board = await Board.findById(invitation.boardId).select("title ownerId").lean();

  if (board) {
    await invitationAnswered({ invitation: declined, board, invitee: req.user, accepted: false });
  } else {
    await invitationCancelled({ invitation: declined });
  }

  res.status(200).json({ success: true, message: "Invitation declined" });
};
