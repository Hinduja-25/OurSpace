import axios from "axios";
import { unionBounds } from "@shared/geometry.js";
import { aiApi } from "../api/endpoints.js";
import { errorCode, errorMessage } from "../api/client.js";
import { useAiStore } from "../stores/aiStore.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { applyChanges } from "./commands.js";
import { elementBounds } from "./elementUtils.js";
import { insertElements, placeElements, revealBounds, visibleArea } from "./insert.js";
import { createId } from "../lib/id.js";

// Runs AI requests and turns their results into a preview the user can apply
// or discard. Applying goes through applyChanges, so it is a single undo step
// and syncs to collaborators like any other edit. Nothing is saved before that.

export const TASK_REQUEST_LABELS = {
  organize: "Organize these elements",
  explain: "Explain this board",
};

// Assistant messages that are real answers (sent back as conversation history).
const ANSWERED = new Set(["done", "preview", "applied", "discarded"]);

let controller = null;
let generation = 0;

const ai = () => useAiStore.getState();

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The board as it would look with the proposal applied (for bounds and ghosts).
export const previewElementsById = (preview, elements) => {
  const byId = { ...elements };
  for (const id of preview.deletes) delete byId[id];
  for (const { id, patch } of preview.updates) if (byId[id]) byId[id] = { ...byId[id], ...patch };
  for (const el of preview.creates) byId[el.id] = el;
  return byId;
};

const previewBounds = (preview) => {
  const { elements } = useBoardStore.getState();
  const after = previewElementsById(preview, elements);
  const boxes = [
    ...preview.creates.map((el) => elementBounds(el, after)),
    ...preview.updates.filter((u) => after[u.id]).map((u) => elementBounds(after[u.id], after)),
    ...preview.deletes.filter((id) => elements[id]).map((id) => elementBounds(elements[id], elements)),
  ];
  return unionBounds(boxes);
};

const isSmallScreen = () => typeof window !== "undefined" && !window.matchMedia("(min-width: 768px)").matches;

const handleResult = (messageId, result) => {
  const store = ai();
  const note = result.skipped
    ? `${plural(result.skipped, "suggestion")} referred to things the AI wasn't shown and ${result.skipped === 1 ? "was" : "were"} left out.`
    : undefined;

  if (result.kind === "text") {
    store.updateMessage(messageId, { text: result.summary, status: "done", note });
    return;
  }

  let preview;
  if (result.kind === "insert") {
    const placement = placeElements(result.elements);
    if (!placement) {
      store.updateMessage(messageId, { text: "The AI didn't produce anything to add.", status: "error" });
      return;
    }
    preview = { messageId, kind: "insert", creates: placement.placed, updates: [], deletes: [], bounds: placement.bounds };
  } else {
    preview = { messageId, kind: "changes", creates: result.creates, updates: result.updates, deletes: result.deletes };
    preview.bounds = previewBounds(preview);
  }

  store.updateMessage(messageId, {
    text: result.summary || "Here's a suggestion.",
    status: "preview",
    note,
    counts: { added: preview.creates.length, changed: preview.updates.length, removed: preview.deletes.length },
  });
  store.setPreview(preview);
  revealBounds(preview.bounds);

  // On phones the drawer would cover the preview; the preview bar stays visible.
  if (isSmallScreen()) store.setOpen(false);
};

/** Sends the current request. `prompt` may be empty for organize and explain. */
export const runAi = async (prompt) => {
  const store = ai();
  const boardId = useBoardStore.getState().board?.id;
  if (store.pending || !boardId) return;

  const task = store.task;
  const text = prompt.trim();
  if (!text && !TASK_REQUEST_LABELS[task]) return;

  discardAiPreview();

  const history = store.messages
    .filter((m) => m.text && (m.role === "user" || ANSWERED.has(m.status)))
    .slice(-10)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 4000) }));

  store.addMessage({ id: createId(), role: "user", task, text: text || TASK_REQUEST_LABELS[task] });
  const reply = { id: createId(), role: "assistant", task, text: "", status: "pending" };
  store.addMessage(reply);
  store.setPending(true);

  const { stageSize } = useUiStore.getState();
  const body = {
    prompt: text,
    selectedIds: useBoardStore.getState().selectedIds.slice(0, 500),
    history,
    ...(stageSize.width > 0 && stageSize.height > 0 ? { viewport: visibleArea() } : {}),
  };

  controller = new AbortController();
  const current = ++generation;

  try {
    const result = await aiApi.run(boardId, task, body, { signal: controller.signal });
    if (current !== generation) return;
    ai().setConfigured(true);
    handleResult(reply.id, result);
  } catch (error) {
    if (current !== generation) return;
    if (axios.isCancel(error)) {
      ai().updateMessage(reply.id, { text: "Stopped.", status: "stopped" });
    } else {
      if (errorCode(error) === "AI_NOT_CONFIGURED") ai().setConfigured(false);
      ai().updateMessage(reply.id, {
        text: errorMessage(error, "The AI request failed. Please try again."),
        status: "error",
      });
    }
  } finally {
    if (current === generation) {
      controller = null;
      ai().setPending(false);
    }
  }
};

export const stopAi = () => controller?.abort();

export const discardAiPreview = () => {
  const { preview, updateMessage, setPreview } = ai();
  if (!preview) return;
  updateMessage(preview.messageId, { status: "discarded" });
  setPreview(null);
};

export const applyAiPreview = () => {
  const { preview, updateMessage, setPreview } = ai();
  if (!preview) return false;

  const { elements } = useBoardStore.getState();
  let applied;

  if (preview.kind === "insert") {
    applied = Boolean(insertElements(preview.creates, { placed: true }));
  } else {
    // Collaborators may have changed the board since the preview was made.
    const creates = preview.creates.filter((el) => !elements[el.id]);
    const updates = preview.updates.filter((u) => elements[u.id]);
    const deletes = preview.deletes.filter((id) => elements[id]);
    applied = applyChanges({ creates, updates, deletes });
    if (applied) {
      const deleted = new Set(deletes);
      const touched = [...creates.map((el) => el.id), ...updates.map((u) => u.id)].filter((id) => !deleted.has(id));
      useBoardStore.getState().setSelection(touched);
      useUiStore.getState().setTool("select");
    }
  }

  if (!applied) return false;
  updateMessage(preview.messageId, { status: "applied" });
  setPreview(null);
  return true;
};

// Asked each time the panel opens (until it says yes), so adding a key and
// restarting the server works without reloading the page.
export const loadAiStatus = async () => {
  if (ai().configured === true) return;
  try {
    const { configured } = await aiApi.status();
    ai().setConfigured(configured);
  } catch {
    // Leave it unknown; a request will report the problem if there is one.
  }
};

// Leaving the board: forget the conversation and ignore late answers.
export const resetAi = () => {
  generation += 1;
  controller?.abort();
  controller = null;
  ai().reset();
};
