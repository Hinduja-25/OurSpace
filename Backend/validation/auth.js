import { z } from "zod";

// Same rules as the original hand-written checks in authController.js.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const email = z
  .string({ error: "Please provide a valid email" })
  .trim()
  .toLowerCase()
  .max(254, "Please provide a valid email")
  .regex(EMAIL_REGEX, "Please provide a valid email");

export const registerSchema = z.object({
  name: z
    .string({ error: "Name, email and password are required" })
    .trim()
    .min(2, "Name must be between 2 and 50 characters")
    .max(50, "Name must be between 2 and 50 characters"),
  email,
  password: z
    .string({ error: "Name, email and password are required" })
    .min(8, "Password must be at least 8 characters and at most 72 UTF-8 bytes")
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, {
      message: "Password must be at least 8 characters and at most 72 UTF-8 bytes",
    }),
});

export const loginSchema = z.object({
  email: z
    .string({ error: "Email and password are required" })
    .trim()
    .toLowerCase()
    .min(1, "Email and password are required")
    .max(254, "Invalid email or password"),
  password: z
    .string({ error: "Email and password are required" })
    .min(1, "Email and password are required")
    .max(1024, "Invalid email or password"),
});
