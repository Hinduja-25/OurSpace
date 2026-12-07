import { z } from "zod";
import { objectId } from "./common.js";
import { stripControlChars } from "../utils/strings.js";
import { AI_TASKS } from "../services/ai/aiService.js";

const MAX_COORD = 10_000_000;

const finite = z.number().finite().min(-MAX_COORD).max(MAX_COORD);

export const aiParams = z.object({
  id: objectId,
  task: z.enum(AI_TASKS),
});

export const aiBodySchema = z.object({
  prompt: z
    .string()
    .transform(stripControlChars)
    .pipe(z.string().trim().max(2000, "Keep the request under 2000 characters"))
    .optional()
    .default(""),
  selectedIds: z.array(z.string().max(64)).max(500).optional().default([]),
  // The visible area in board coordinates.
  viewport: z
    .object({
      x: finite,
      y: finite,
      width: z.number().finite().positive().max(MAX_COORD),
      height: z.number().finite().positive().max(MAX_COORD),
    })
    .optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().transform(stripControlChars).pipe(z.string().max(4000)),
      })
    )
    .max(10)
    .optional()
    .default([]),
});
