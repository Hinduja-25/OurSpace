import { randomUUID } from "node:crypto";
import { LIMITS as ELEMENT_LIMITS, isBoxType, isConnectorType } from "../../shared/elements.js";
import { getBounds, getCenter, unionBounds } from "../../shared/geometry.js";
import { buildDiagram } from "../../shared/diagram/builder.js";
import { layeredLayout, radialLayout, gridLayout } from "../../shared/diagram/layouts.js";
import { AppError } from "../../utils/AppError.js";
import { getGenerator } from "./geminiClient.js";
import { JSON_SCHEMAS, REPLY_SCHEMAS } from "./schemas.js";
import { SYSTEM_PROMPTS } from "./prompts.js";
import { selectContext, describeContext } from "./context.js";
import { planModifications } from "./modify.js";

export { planModifications };

export const AI_TASKS = Object.freeze(["generate", "brainstorm", "modify", "organize", "explain"]);

// Tasks that read the board. generate and brainstorm only need the request.
const USES_CONTEXT = new Set(["modify", "organize", "explain"]);

const TEMPERATURE = { generate: 0.4, brainstorm: 0.9, modify: 0.2, organize: 0.1, explain: 0.3 };

const DEFAULT_PROMPTS = {
  organize: "Arrange these elements so the diagram is easy to read.",
  explain: "Explain what this board shows.",
};

// ---------------------------------------------------------------------------
// Talking to the model

// Previous turns as Gemini contents: roles alternate and start with "user".
const historyContents = (history = []) => {
  const contents = [];
  for (const turn of history.slice(-10)) {
    const role = turn.role === "assistant" ? "model" : "user";
    const text = String(turn.text ?? "").trim();
    if (!text) continue;
    const last = contents[contents.length - 1];
    if (last?.role === role) last.parts[0].text += `\n\n${text}`;
    else contents.push({ role, parts: [{ text }] });
  }
  while (contents[0]?.role === "model") contents.shift();
  // The new request is a user turn, so the history must end with the model.
  if (contents[contents.length - 1]?.role === "user") contents.pop();
  return contents;
};

const parseReply = (task, raw) => {
  let data;
  try {
    data = JSON.parse(String(raw).replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ""));
  } catch {
    return { ok: false, problem: "The reply was not valid JSON." };
  }
  const result = REPLY_SCHEMAS[task].safeParse(data);
  if (result.success) return { ok: true, value: result.data };

  const problems = result.error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
  return { ok: false, problem: `The reply did not match the schema: ${problems}` };
};

// Asks the model, validates the answer and gives it one chance to repair it.
export const askModel = async (task, { request, history }) => {
  const generate = getGenerator();
  const contents = [...historyContents(history), { role: "user", parts: [{ text: request }] }];
  const call = (list) =>
    generate({ system: SYSTEM_PROMPTS[task], contents: list, schema: JSON_SCHEMAS[task], temperature: TEMPERATURE[task] });

  const first = await call(contents);
  const parsed = parseReply(task, first);
  if (parsed.ok) return parsed.value;

  const retry = await call([
    ...contents,
    { role: "model", parts: [{ text: String(first).slice(0, 4000) }] },
    { role: "user", parts: [{ text: `${parsed.problem}\nReply again with JSON that matches the required schema exactly.` }] },
  ]);
  const repaired = parseReply(task, retry);
  if (repaired.ok) return repaired.value;

  throw new AppError(502, "The AI gave an answer we couldn't use. Please try again or rephrase.", "AI_INVALID_RESPONSE");
};

// ---------------------------------------------------------------------------
// Helpers

const maxZ = (elements) => elements.reduce((max, el) => Math.max(max, Number(el.zIndex) || 0), 0);

const checkRoom = (existing, adding) => {
  if (existing + adding > ELEMENT_LIMITS.maxElementsPerBoard) {
    throw new AppError(
      422,
      `This would exceed the limit of ${ELEMENT_LIMITS.maxElementsPerBoard} elements on a board.`,
      "LIMIT"
    );
  }
};

const viewportCenter = (viewport) => (viewport ? getCenter(viewport) : { x: 0, y: 0 });

// ---------------------------------------------------------------------------
// generate / brainstorm: a new diagram, placed in the middle of the screen

const brainstormSpec = (reply) => {
  const groups = (reply.groups ?? []).filter((g) => reply.ideas.some((idea) => idea.group === g.key));

  if (groups.length >= 2) {
    const known = new Set(groups.map((g) => g.key));
    const other = { key: "__other", title: "Other", color: "gray" };
    const ideas = reply.ideas.map((idea, i) => ({
      key: `i${i}`,
      label: idea.text,
      shape: "sticky",
      color: idea.color ?? groups.find((g) => g.key === idea.group)?.color,
      section: known.has(idea.group) ? idea.group : other.key,
    }));
    const sections = ideas.some((n) => n.section === other.key) ? [...groups, other] : groups;
    const longest = Math.max(...sections.map((s) => ideas.filter((n) => n.section === s.key).length));
    return {
      layout: { type: "sections", columns: Math.min(sections.length, 4), nodeColumns: longest > 4 ? 2 : 1 },
      sections,
      nodes: ideas,
      edges: [],
    };
  }

  // No groups: the topic in the middle, ideas around it.
  const nodes = [
    { key: "topic", label: reply.topic || "Ideas", shape: "ellipse", color: "purple", bold: true },
    ...reply.ideas.map((idea, i) => ({ key: `i${i}`, label: idea.text, shape: "sticky", color: idea.color })),
  ];
  return {
    layout: { type: "radial", root: "topic" },
    nodes,
    edges: reply.ideas.map((_, i) => ({ from: "topic", to: `i${i}`, hidden: true })),
  };
};

const insertResult = (spec, summary, { elements, viewport }) => {
  const built = buildDiagram(spec, {
    createId: randomUUID,
    center: viewportCenter(viewport),
    zStart: Math.floor(maxZ(elements)) + 1,
  });
  if (built.elements.length === 0) {
    throw new AppError(502, "The AI didn't produce anything to add. Try rephrasing.", "AI_EMPTY");
  }
  checkRoom(elements.length, built.elements.length);
  return { kind: "insert", summary, elements: built.elements, bounds: built.bounds };
};

// ---------------------------------------------------------------------------
// organize: the model picks a layout, the layout engine places the shapes

const readingOrder = (a, b) => a.y - b.y || a.x - b.x;

export const planOrganize = (reply, { context }) => {
  const boxes = context.filter((el) => isBoxType(el.type) && !el.locked).sort(readingOrder);
  if (boxes.length < 2) {
    throw new AppError(422, "Select at least two shapes to organize (or show them on screen).", "AI_NOTHING_TO_ORGANIZE");
  }

  const ids = new Set(boxes.map((b) => b.id));

  // Optionally give every shape (except text) the size of the largest one.
  const sizable = boxes.filter((b) => b.type !== "text");
  const uniform = reply.sameSize && sizable.length >= 2
    ? { width: Math.max(...sizable.map((b) => b.width)), height: Math.max(...sizable.map((b) => b.height)) }
    : null;
  const sizeOf = (b) => {
    if (!uniform || b.type === "text") return getBounds(b);
    const side = Math.max(uniform.width, uniform.height);
    return b.type === "circle" ? { width: side, height: side } : uniform;
  };

  const nodes = boxes.map((b) => {
    const { width, height } = sizeOf(b);
    return { key: b.id, width, height };
  });
  const edges = context
    .filter((el) => isConnectorType(el.type) && ids.has(el.sourceId) && ids.has(el.targetId) && el.sourceId !== el.targetId)
    .map((el) => ({ from: el.sourceId, to: el.targetId, label: el.text }));

  let positions;
  if (reply.layout === "grid" || edges.length === 0) {
    positions = gridLayout(nodes, { columns: reply.columns, gap: 40 });
  } else if (reply.layout === "radial") {
    let root = ids.has(reply.root) ? reply.root : null;
    if (!root) {
      const degree = new Map();
      for (const e of edges) for (const k of [e.from, e.to]) degree.set(k, (degree.get(k) ?? 0) + 1);
      root = [...degree].sort((a, b) => b[1] - a[1])[0][0];
    }
    positions = radialLayout(nodes, edges, { root });
  } else {
    positions = layeredLayout(nodes, edges, {
      direction: reply.direction === "LR" ? "LR" : "TB",
      rankGap: edges.some((e) => e.label) ? 90 : 70,
    });
  }

  // Keep the arrangement where the shapes were: same top-left corner.
  const before = unionBounds(boxes.map(getBounds));
  const after = unionBounds(nodes.map((n) => ({ ...positions.get(n.key), width: n.width, height: n.height })));
  const dx = before.x - after.x;
  const dy = before.y - after.y;
  const round = (v) => Math.round(v * 100) / 100;

  const changed = (a, b) => Math.abs(a - (b ?? 0)) > 0.5;
  const updates = [];
  for (const [i, box] of boxes.entries()) {
    const p = positions.get(box.id);
    const patch = {};
    const x = round(p.x + dx);
    const y = round(p.y + dy);
    if (changed(x, box.x) || changed(y, box.y)) Object.assign(patch, { x, y });
    if (uniform && box.type !== "text") {
      const { width, height } = nodes[i];
      if (changed(width, box.width) || changed(height, box.height)) Object.assign(patch, { x, y, width, height });
    }
    if (Object.keys(patch).length > 0) updates.push({ id: box.id, patch });
  }
  return { creates: [], updates, deletes: [], skipped: 0 };
};

// ---------------------------------------------------------------------------

// What to say when a modify/organize reply would not change anything.
const noChangeMessage = (task, reply) => {
  if (task === "organize") return "These elements are already arranged that way, so nothing needs to change.";
  // With no actions at all, the model's summary is its explanation of why.
  if (reply.actions.length === 0 && reply.summary) return reply.summary;
  return "Nothing changed: the AI's suggestion couldn't be applied to these elements. Try selecting the elements you mean, or rephrase the request.";
};

/**
 * Runs one AI task on a board.
 * elements: every element on the board (serialized).
 * Returns { kind: "insert" | "changes" | "text", summary, ... }.
 */
export const runAiTask = async (task, { prompt, selectedIds, viewport, history, elements }) => {
  const userPrompt = (prompt ?? "").trim() || DEFAULT_PROMPTS[task];
  if (!userPrompt) throw new AppError(400, "Describe what you'd like the AI to do.", "BAD_REQUEST");

  let context = null;
  let request = `Request: ${userPrompt}`;

  if (USES_CONTEXT.has(task)) {
    context = selectContext(elements, { selectedIds, viewport });
    if (context.elements.length === 0 && task !== "explain") {
      throw new AppError(
        422,
        "There's nothing on screen to work with. Select some elements or move them into view.",
        "AI_EMPTY_CONTEXT"
      );
    }
    request = `${describeContext(context)}\n\n${request}`;
  }

  const reply = await askModel(task, { request, history });
  const meta = context ? { scope: context.scope, contextCount: context.elements.length } : {};

  switch (task) {
    case "generate":
      return { ...insertResult(reply, reply.summary, { elements, viewport }), ...meta };

    case "brainstorm":
      return { ...insertResult(brainstormSpec(reply), reply.summary, { elements, viewport }), ...meta };

    case "explain":
      return { kind: "text", summary: reply.summary, ...meta };

    case "modify":
    case "organize": {
      const plan =
        task === "modify"
          ? planModifications(reply, { context: context.elements, elements, viewport })
          : planOrganize(reply, { context: context.elements });
      const count = plan.creates.length + plan.updates.length + plan.deletes.length;
      if (count === 0) {
        // Never pass on a claim of success when nothing would change.
        return { kind: "text", summary: noChangeMessage(task, reply), noChanges: true, skipped: plan.skipped, ...meta };
      }
      checkRoom(elements.length, plan.creates.length);
      return { kind: "changes", summary: reply.summary, ...plan, ...meta };
    }

    default:
      throw new AppError(404, "Unknown AI task", "NOT_FOUND");
  }
};
