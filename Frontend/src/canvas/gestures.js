import { BOX_TYPES, isPointType, isConnectorType } from "@shared/elements.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { previewUpdates, updateElements, selectIds } from "./commands.js";
import { snap, normalizeRotation, expandGroups } from "./elementUtils.js";
import { measureTextHeight } from "./textMeasure.js";
import { sendMoves, finishMoves } from "../realtime/boardSession.js";

// Dragging and transforming elements. During a gesture the store is updated
// locally (so attached connectors follow) once per animation frame; the final
// result is committed as one undoable change when the gesture ends.

let drag = null;
let frame = null;
let pendingPreview = null;

const round = (value) => Math.round(value * 100) / 100;

const isMovable = (el) => el && !el.locked && !(isConnectorType(el.type) && (el.sourceId || el.targetId));

const flushPreview = () => {
  frame = null;
  if (pendingPreview) previewUpdates(pendingPreview);
  pendingPreview = null;
};

const positionsFor = (node) => {
  const { snapToGrid } = useUiStore.getState();
  if (snapToGrid) {
    node.x(snap(node.x(), true));
    node.y(snap(node.y(), true));
  }

  const start = drag.start[drag.anchorId];
  const dx = node.x() - start.x;
  const dy = node.y() - start.y;

  return Object.entries(drag.start).map(([id, p]) => ({
    id,
    patch: { x: round(p.x + dx), y: round(p.y + dy) },
    moved: dx !== 0 || dy !== 0,
  }));
};

export const beginDrag = (id, additive = false) => {
  const { selectedIds, elements } = useBoardStore.getState();

  let ids = selectedIds;
  if (!selectedIds.includes(id)) {
    selectIds([id], { additive });
    ids = additive ? [...selectedIds, ...expandGroups([id], elements)] : expandGroups([id], elements);
  }

  const movable = ids.filter((i) => isMovable(elements[i]));
  if (!movable.includes(id)) movable.push(id);

  drag = {
    anchorId: id,
    start: Object.fromEntries(movable.map((i) => [i, { x: elements[i].x, y: elements[i].y }])),
  };
};

const asMoves = (positions) => positions.map(({ id, patch }) => ({ id, x: patch.x, y: patch.y }));

export const moveDrag = (node) => {
  if (!drag) return;
  const positions = positionsFor(node);
  pendingPreview = positions.map(({ id, patch }) => ({ id, patch }));
  frame ??= requestAnimationFrame(flushPreview);
  sendMoves(asMoves(positions)); // live preview for collaborators
};

export const endDrag = (node) => {
  if (!drag) return;

  if (frame) cancelAnimationFrame(frame);
  frame = null;
  pendingPreview = null;

  const positions = positionsFor(node);
  const start = drag.start;
  drag = null;

  finishMoves(asMoves(positions));
  if (!positions[0]?.moved) return;

  updateElements(positions.map(({ id, patch }) => ({ id, patch, before: start[id] })));
};

// Converts Konva's scale on transformed nodes into real sizes/points.
export const commitTransform = (nodes) => {
  const { elements } = useBoardStore.getState();

  const updates = nodes
    .map((node) => {
      const el = elements[node.id()];
      if (!el) return null;

      const sx = Math.abs(node.scaleX());
      const sy = Math.abs(node.scaleY());
      node.scaleX(1);
      node.scaleY(1);

      const patch = {
        x: round(node.x()),
        y: round(node.y()),
        rotation: normalizeRotation(node.rotation()),
      };

      if (isPointType(el.type)) {
        patch.points = el.points.map((v, i) => round(i % 2 === 0 ? v * sx : v * sy));
      } else if (el.type === "circle") {
        const size = round(Math.max(5, el.width * sx, el.height * sy));
        patch.width = size;
        patch.height = size;
      } else if (BOX_TYPES.includes(el.type)) {
        patch.width = round(Math.max(5, el.width * sx));
        patch.height = round(Math.max(5, el.height * sy));
        if (el.type === "text") {
          patch.height = measureTextHeight({ ...el, width: patch.width });
        }
      }

      return { id: el.id, patch };
    })
    .filter(Boolean);

  updateElements(updates);
};
