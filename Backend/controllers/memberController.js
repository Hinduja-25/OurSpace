import BoardMember from "../models/boardMember.js";
import BoardVisit from "../models/boardVisit.js";
import User from "../models/user.js";
import { badRequest, forbidden, notFound } from "../utils/AppError.js";
import { updateMemberAccess } from "../realtime/bridge.js";
import { memberRemoved, roleChanged } from "../services/notifications/boardEvents.js";

const serializeMember = (member, { showEmail, requesterId }) => ({
  userId: member.userId._id.toString(),
  name: member.userId.name,
  ...(showEmail ? { email: member.userId.email } : {}),
  role: member.role,
  addedAt: member.createdAt,
  isYou: member.userId._id.toString() === requesterId,
});

// GET /api/boards/:id/members — any member can see who collaborates;
// email addresses are visible only to the owner.
export const listMembers = async (req, res) => {
  const board = req.board;
  const isOwner = req.boardRole === "owner";

  const [owner, members] = await Promise.all([
    User.findById(board.ownerId).select("name email").lean(),
    BoardMember.find({ boardId: board._id })
      .populate("userId", "name email")
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  const options = { showEmail: isOwner, requesterId: req.user.id };

  res.status(200).json({
    success: true,
    members: [
      serializeMember(
        { userId: owner, role: "owner", createdAt: board.createdAt },
        { ...options, showEmail: isOwner }
      ),
      // Skip memberships whose user account was deleted.
      ...members.filter((m) => m.userId).map((m) => serializeMember(m, options)),
    ],
  });
};

// PATCH /api/boards/:id/members/:userId { role } — owner changes a role.
// People are notified (and coalesced, see roleChanged) only on a real change.
export const updateMemberRole = async (req, res) => {
  const { userId } = req.valid.params;
  const role = req.body.role;

  const previous = await BoardMember.findOneAndUpdate(
    { boardId: req.board._id, userId },
    { $set: { role } },
    { returnDocument: "before" }
  ).populate("userId", "name email");

  if (!previous) {
    throw notFound("This user is not a collaborator on the board");
  }

  const member = { ...previous.toObject(), role };

  if (previous.role !== role) {
    // Connected sessions of that user switch role immediately.
    await updateMemberAccess(req.board._id.toString(), userId, role);
    await roleChanged({ board: req.board, userId, previousRole: previous.role, role, actor: req.user });
  }

  res.status(200).json({
    success: true,
    message: "Permission updated",
    member: serializeMember(member, { showEmail: true, requesterId: req.user.id }),
  });
};

// DELETE /api/boards/:id/members/:userId — the owner removes a collaborator,
// or a collaborator leaves the board themselves.
export const removeMember = async (req, res) => {
  const { userId } = req.valid.params;
  const isSelf = userId === req.user.id;

  if (req.boardRole !== "owner" && !isSelf) {
    throw forbidden("Only the owner can remove collaborators");
  }

  if (req.boardRole === "owner" && isSelf) {
    throw badRequest("The owner cannot leave their own board");
  }

  const result = await BoardMember.deleteOne({ boardId: req.board._id, userId });

  if (result.deletedCount === 0) {
    throw notFound("This user is not a collaborator on the board");
  }

  await BoardVisit.deleteOne({ boardId: req.board._id, userId });
  await updateMemberAccess(req.board._id.toString(), userId, null);

  // Leaving is the user's own choice; being removed is worth telling them.
  if (!isSelf) {
    await memberRemoved({ board: req.board, userId, actor: req.user });
  }

  res.status(200).json({
    success: true,
    message: isSelf ? "You left the board" : "Collaborator removed",
  });
};
