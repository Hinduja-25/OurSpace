import express from "express";
import { protect } from "../middlewares/authMiddleware.js";
import { requireBoardPermission } from "../middlewares/boardAccessMiddleware.js";
import { validate } from "../middlewares/validate.js";
import {
  listBoards,
  createBoard,
  getBoard,
  renameBoard,
  deleteBoard,
  applyBoardOperations,
} from "../controllers/boardController.js";
import { listMembers, updateMemberRole, removeMember } from "../controllers/memberController.js";
import { cancelInvitation, createInvitation, listInvitations } from "../controllers/invitationController.js";
import {
  cancelMyAccessRequest,
  getMyAccessRequest,
  listAccessRequests,
  requestAccess,
} from "../controllers/accessRequestController.js";
import { createInvite, listInvites, revokeInvite } from "../controllers/inviteController.js";
import { prepareBoardImport } from "../controllers/importController.js";
import { importBodySchema } from "../services/importService.js";
import { requireAi, requireAiPermission, runBoardAi } from "../controllers/aiController.js";
import { aiLimiter, inviteLimiter } from "../middlewares/rateLimits.js";
import { aiParams, aiBodySchema } from "../validation/ai.js";
import { boardIdParams } from "../validation/common.js";
import { boardInvitationParams, createInvitationSchema, requestAccessSchema } from "../validation/notifications.js";
import {
  createBoardSchema,
  renameBoardSchema,
  listBoardsQuery,
  updateMemberSchema,
  memberParams,
  createInviteSchema,
  inviteParams,
  operationsBodySchema,
} from "../validation/board.js";

const router = express.Router();

router.use(protect);

// Boards
router.get("/", validate({ query: listBoardsQuery }), listBoards);
router.post("/", validate({ body: createBoardSchema }), createBoard);

router.get("/:id", validate({ params: boardIdParams }), requireBoardPermission("view"), getBoard);

router.patch(
  "/:id",
  validate({ params: boardIdParams, body: renameBoardSchema }),
  requireBoardPermission("rename"),
  renameBoard
);

router.delete("/:id", validate({ params: boardIdParams }), requireBoardPermission("deleteBoard"), deleteBoard);

// Element operations
router.post(
  "/:id/operations",
  validate({ params: boardIdParams, body: operationsBodySchema }),
  requireBoardPermission("editElements"),
  applyBoardOperations
);

// Import an exported board file (validated here, inserted by the client).
router.post(
  "/:id/import",
  validate({ params: boardIdParams, body: importBodySchema }),
  requireBoardPermission("editElements"),
  prepareBoardImport
);

// AI assistant: generate, brainstorm, modify, organize (editors) and explain
// (anyone with access). Returns a proposal; nothing is saved here.
router.post(
  "/:id/ai/:task",
  validate({ params: aiParams, body: aiBodySchema }),
  requireAi,
  requireBoardPermission("view"),
  requireAiPermission,
  aiLimiter,
  runBoardAi
);

// Collaborators
router.get("/:id/members", validate({ params: boardIdParams }), requireBoardPermission("view"), listMembers);

router.patch(
  "/:id/members/:userId",
  validate({ params: memberParams, body: updateMemberSchema }),
  requireBoardPermission("managePermissions"),
  updateMemberRole
);

// Any member may call this; the controller allows owner-removes-anyone or self-leave.
router.delete(
  "/:id/members/:userId",
  validate({ params: memberParams }),
  requireBoardPermission("view"),
  removeMember
);

// Invitations by email: the invitee joins after accepting (see /api/invitations).
router.get("/:id/invitations", validate({ params: boardIdParams }), requireBoardPermission("invite"), listInvitations);

router.post(
  "/:id/invitations",
  validate({ params: boardIdParams, body: createInvitationSchema }),
  requireBoardPermission("invite"),
  inviteLimiter,
  createInvitation
);

router.delete(
  "/:id/invitations/:invitationId",
  validate({ params: boardInvitationParams }),
  requireBoardPermission("invite"),
  cancelInvitation
);

// Access requests. Asking needs no access to the board; listing is for the
// owner, who decides through /api/access-requests.
router.get(
  "/:id/access-requests",
  validate({ params: boardIdParams }),
  requireBoardPermission("managePermissions"),
  listAccessRequests
);
router.get("/:id/access-requests/mine", validate({ params: boardIdParams }), getMyAccessRequest);
router.post(
  "/:id/access-requests",
  validate({ params: boardIdParams, body: requestAccessSchema }),
  inviteLimiter,
  requestAccess
);
router.delete("/:id/access-requests/mine", validate({ params: boardIdParams }), cancelMyAccessRequest);

// Invitation links
router.get("/:id/invites", validate({ params: boardIdParams }), requireBoardPermission("invite"), listInvites);

router.post(
  "/:id/invites",
  validate({ params: boardIdParams, body: createInviteSchema }),
  requireBoardPermission("invite"),
  createInvite
);

router.delete(
  "/:id/invites/:inviteId",
  validate({ params: inviteParams }),
  requireBoardPermission("invite"),
  revokeInvite
);

export default router;
