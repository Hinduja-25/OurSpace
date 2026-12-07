import { GoogleGenAI, ApiError } from "@google/genai";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

// The only place that talks to Gemini. Everything else calls the generator
// returned by getGenerator(), which tests replace with a fake.
//
// A generator takes { system, contents, schema, temperature, thinking } and
// resolves to the raw text of the model's reply (expected to be JSON).
//
// Gemini is often briefly overloaded (503) or slow. Each request first goes to
// GEMINI_MODEL; if that is overloaded, too slow, out of quota or retired, it
// is retried once on GEMINI_FALLBACK_MODEL.

const PRIMARY_TIMEOUT_MS = 45_000;
const FALLBACK_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_TOKENS = 8192;

// Tests never reach the real API, even if a key is present in .env.
export const isAiConfigured = () => !env.isTest && Boolean(env.GEMINI_API_KEY);

const notConfigured = () =>
  new AppError(503, "The AI assistant isn't set up on this server yet.", "AI_NOT_CONFIGURED");

const statusOf = (error) => (error instanceof ApiError ? error.status : error?.status);
const isTimeout = (error) => error?.name === "AbortError" || error?.name === "TimeoutError";
const isModelMissing = (error) =>
  statusOf(error) === 404 || /models\/\S+ (is not found|is no longer available)/i.test(String(error?.message ?? ""));

// Failures that another model may not have: worth trying the fallback.
const shouldFallBack = (error) => {
  if (error instanceof AppError) return false;
  const status = statusOf(error);
  return isTimeout(error) || isModelMissing(error) || status === 429 || status === 500 || status === 503 || status === 504;
};

// Turns SDK and network failures into messages that are safe to show.
const toAppError = (error, model = env.GEMINI_MODEL) => {
  if (error instanceof AppError) return error;

  if (isTimeout(error)) {
    return new AppError(504, "The AI took too long to answer. Please try again.", "AI_TIMEOUT");
  }

  const status = statusOf(error);
  const message = String(error?.message ?? "");

  if (/free tier is not available|set up billing|BILLING/i.test(message)) {
    return new AppError(
      503,
      "Google's free tier isn't available for this API key's project. Enable billing at aistudio.google.com/billing, or use a key from another project.",
      "AI_BILLING_REQUIRED"
    );
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return new AppError(429, "The AI service is busy or out of quota. Please try again in a minute.", "AI_RATE_LIMITED");
  }
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
    return new AppError(503, "Google rejected the server's Gemini API key. Check GEMINI_API_KEY in Backend/.env.", "AI_KEY_REJECTED");
  }
  // Google retires models; a retired or misspelled model name gives 404.
  if (isModelMissing(error)) {
    return new AppError(
      503,
      `The AI model "${model}" isn't available. Set GEMINI_MODEL in Backend/.env to a current model, e.g. gemini-3.5-flash.`,
      "AI_MODEL_UNAVAILABLE"
    );
  }
  if (status === 503 || status === 500 || /UNAVAILABLE|high demand|overloaded/i.test(message)) {
    return new AppError(503, "Google's AI service is overloaded right now. Please try again in a minute.", "AI_UNAVAILABLE");
  }
  if (status === 400) {
    return new AppError(502, "The AI service could not handle this request. Try rephrasing it.", "AI_BAD_REQUEST");
  }
  return new AppError(502, "The AI service is temporarily unavailable. Please try again.", "AI_UNAVAILABLE");
};

// Models to try, in order.
export const modelChain = () => {
  const fallback = env.GEMINI_FALLBACK_MODEL;
  const useFallback = fallback && fallback !== "none" && fallback !== env.GEMINI_MODEL;
  return useFallback ? [env.GEMINI_MODEL, fallback] : [env.GEMINI_MODEL];
};

let client = null;

const callModel = async (model, { system, contents, schema, temperature, thinking }, timeoutMs) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await client.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        temperature,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        // Little or no "thinking": far faster, and the layout engine does the hard part.
        ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}),
        abortSignal: controller.signal,
      },
    });

    const blocked = response.promptFeedback?.blockReason || response.candidates?.[0]?.finishReason === "SAFETY";
    if (blocked) {
      throw new AppError(422, "The AI declined this request. Try asking in a different way.", "AI_BLOCKED");
    }

    const text = response.text;
    if (!text) {
      throw new AppError(502, "The AI returned an empty answer. Please try again.", "AI_EMPTY");
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
};

const geminiGenerator = async ({ system, contents, schema, temperature = 0.4, thinking = "MINIMAL" }) => {
  if (!isAiConfigured()) throw notConfigured();
  client ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

  const models = modelChain();
  let firstError = null;

  for (const [index, model] of models.entries()) {
    try {
      const timeout = index === 0 ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS;
      return await callModel(model, { system, contents, schema, temperature, thinking }, timeout);
    } catch (error) {
      // Never log the request itself (it contains board content); the status is enough.
      if (!(error instanceof AppError)) {
        console.error(`Gemini request to ${model} failed (${statusOf(error) ?? error?.name ?? "error"})`);
      }
      firstError ??= { error, model };
      if (index < models.length - 1 && shouldFallBack(error)) continue;

      // A retired main model is the most useful thing to report: it needs a config change.
      const reported = isModelMissing(firstError.error) ? firstError : { error, model };
      throw toAppError(reported.error, reported.model);
    }
  }
  throw notConfigured(); // not reached: the chain always has at least one model
};

let generator = geminiGenerator;

export const getGenerator = () => generator;

// Whether AI requests can be served (a fake generator counts as available).
export const isAiAvailable = () => (generator === geminiGenerator ? isAiConfigured() : true);

// For tests: replace the model with a fake; call with no argument to restore.
export const setGenerator = (fake) => {
  generator = fake ?? geminiGenerator;
};

export { toAppError };
