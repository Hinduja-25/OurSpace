import { can } from "../shared/permissions.js";
import { AppError } from "../utils/AppError.js";
import { loadBoardElements } from "../services/operationService.js";
import { runAiTask } from "../services/ai/aiService.js";
import { isAiAvailable } from "../services/ai/geminiClient.js";

// GET /api/ai/status: whether the assistant can be used on this server.
export const getAiStatus = (_req, res) => {
  res.status(200).json({ success: true, configured: isAiAvailable() });
};

// Rejects before any work when the server has no AI key.
export const requireAi = (_req, _res, next) => {
  if (!isAiAvailable()) {
    throw new AppError(503, "The AI assistant isn't set up on this server yet.", "AI_NOT_CONFIGURED");
  }
  next();
};

// Viewers may only ask for explanations; everything else needs edit rights.
export const requireAiPermission = (req, _res, next) => {
  const action = req.params.task === "explain" ? "explainWithAI" : "useAI";
  if (!can(req.boardRole, action)) {
    throw new AppError(403, "Viewers can only use the AI to explain the board.", "FORBIDDEN");
  }
  next();
};

// POST /api/boards/:id/ai/:task
// Returns a proposal; nothing is saved. The client previews it and, when the
// user applies it, sends ordinary operations (synced and undoable).
export const runBoardAi = async (req, res) => {
  const elements = await loadBoardElements(req.board._id);
  const result = await runAiTask(req.params.task, { ...req.body, elements });
  res.status(200).json({ success: true, task: req.params.task, ...result });
};
