import { z } from "zod";
import { MEMBER_ROLES } from "../models/boardMember.js";
import { objectId } from "./common.js";
import { stripControlChars } from "../utils/strings.js";

const role = z.enum(MEMBER_ROLES, { error: "Role must be editor or viewer" });

// --- Notifications ---------------------------------------------------------

export const listNotificationsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/, "Invalid cursor").optional(),
  unread: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((value) => value === "true" || value === "1"),
});

export const notificationParams = z.object({ notificationId: objectId });

export const setReadSchema = z.object({ read: z.boolean().default(true) });

// --- Invitations by email --------------------------------------------------

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Please provide a valid email"),
  role,
});

export const boardInvitationParams = z.object({ id: objectId, invitationId: objectId });

export const invitationParams = z.object({ invitationId: objectId });

// --- Access requests -------------------------------------------------------

export const requestAccessSchema = z.object({
  role: role.default("viewer"),
  message: z
    .string()
    .transform(stripControlChars)
    .pipe(z.string().trim().max(300, "Message must be at most 300 characters"))
    .default(""),
});

export const accessRequestParams = z.object({ requestId: objectId });

// The owner may grant a different role than the one requested.
export const decideAccessSchema = z.object({ role: role.optional() });
