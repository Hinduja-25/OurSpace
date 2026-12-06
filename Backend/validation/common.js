import mongoose from "mongoose";
import { z } from "zod";

export const objectId = z
  .string()
  .refine((value) => mongoose.isValidObjectId(value), { message: "Invalid ID" });

export const boardIdParams = z.object({ id: objectId });
