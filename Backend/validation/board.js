import { z } from "zod";
import { MEMBER_ROLES } from "../models/boardMember.js";
import { objectId } from "./common.js";
import { stripControlChars } from "../utils/strings.js";

const title = z
  .string({ error: "Title must be between 1 and 100 characters" })
  .transform(stripControlChars)
  .pipe(
    z
      .string()
      .trim()
      .min(1, "Title must be between 1 and 100 characters")
      .max(100, "Title must be between 1 and 100 characters")
  );

export const createBoardSchema = z.object({
  title: title.optional(),
});

export const renameBoardSchema = z.object({
  title,
});

export const listBoardsQuery = z.object({
  search: z.string().trim().max(100).optional(),
  filter: z.enum(["all", "owned", "shared", "recent"]).default("all"),
});

const role = z.enum(MEMBER_ROLES, { error: "Role must be editor or viewer" });

export const addMemberSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Please provide a valid email"),
  role,
});

export const updateMemberSchema = z.object({ role });

export const memberParams = z.object({ id: objectId, userId: objectId });

export const INVITE_EXPIRY = Object.freeze({
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
});

export const createInviteSchema = z.object({
  role,
  expiresIn: z.enum(Object.keys(INVITE_EXPIRY)).default("7d"),
});

export const inviteParams = z.object({ id: objectId, inviteId: objectId });

export const inviteTokenParams = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/, "Invalid invitation link"),
});

export const operationsBodySchema = z.object({
  // Each op is validated individually by the operation service so that one
  // bad op produces a per-op error instead of rejecting the whole batch.
  ops: z.array(z.record(z.string(), z.unknown())).min(1).max(200),
});
