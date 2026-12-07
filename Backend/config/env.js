import path from "node:path";
import { fileURLToPath } from "node:url";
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

  // Reverse proxies in front of the app in production, used to find the
  // visitor's IP for rate limits. 1 for Render or Railway alone; 2 when the
  // frontend host (e.g. Vercel) also proxies /api to this server.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),

  // Folder of the built frontend to serve. Defaults to ../Frontend/dist in
  // production; "none" turns it off (e.g. when the frontend is hosted elsewhere).
  CLIENT_DIST: z.string().optional(),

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

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const resolveClientDist = () => {
  if (values.CLIENT_DIST === "none") return null;
  if (values.CLIENT_DIST) return path.resolve(backendDir, values.CLIENT_DIST);
  return values.NODE_ENV === "production" ? path.resolve(backendDir, "../Frontend/dist") : null;
};

export const env = Object.freeze({
  ...values,
  isProduction: values.NODE_ENV === "production",
  isTest: values.NODE_ENV === "test",
  clientDist: resolveClientDist(),
  clientOrigins: values.CLIENT_URL.split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean),
});
