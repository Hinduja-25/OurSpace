import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

const isTest = process.env.NODE_ENV === "test";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),

  // Not required in tests: the test suite connects to MONGODB_URI_TEST itself.
  MONGODB_URI: isTest ? z.string().optional() : z.string().min(1, "MONGODB_URI is required"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("1d"),

  // Comma-separated list of allowed browser origins.
  CLIENT_URL: z.string().default("http://localhost:5173"),

  COOKIE_NAME: z.string().default("wb_token"),

  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash"),
  // Used when the main model is overloaded, too slow or retired. "none" turns it off.
  GEMINI_FALLBACK_MODEL: z.string().default("gemini-3.5-flash-lite"),
});

const parsed = envSchema.safeParse({
  ...process.env,
  // Tests sign their own tokens and never use the real secret.
  JWT_SECRET: isTest ? "test-secret-test-secret-test-secret-0000" : process.env.JWT_SECRET,
});

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  console.error(`Invalid environment configuration:\n${problems}`);
  process.exit(1);
}

const values = parsed.data;

export const env = Object.freeze({
  ...values,
  isProduction: values.NODE_ENV === "production",
  isTest: values.NODE_ENV === "test",
  clientOrigins: values.CLIENT_URL.split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean),
});
