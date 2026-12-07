import { randomUUID } from "node:crypto";
import { isBoxType, isConnectorType, STICKY_COLORS } from "../../shared/elements.js";
import { getBounds, getCenter, unionBounds, boundsIntersect } from "../../shared/geometry.js";
import { buildNode, nodeBox, colorPatch, connectorElement } from "../../shared/diagram/builder.js";

// Turns the model's "modify" actions into element changes. The model may only
// refer to elements it was shown (the context); anything else is skipped.
// Geometry (sizes, alignment, spacing, placement) is computed here, never
// taken from the model as raw coordinates.

const NODE_GAP = 80;
const MIN_SIZE = 20;
const MAX_SIZE = 4000;
const SWAPPABLE_SHAPES = ["rectangle", "ellipse", "circle", "diamond", "sticky"];

const round = (value) => Math.round(value * 100) / 100;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const maxZ = (elements) => elements.reduce((max, el) => Math.max(max, Number(el.zIndex) || 0), 0);
const positive = (value) => (Number.isFinite(value) && value > 0 ? value : undefined);

// Shapes whose width and height can be set freely (text height follows its content).
const isBox = (el) => isBoxType(el.type);
const isSizable = (el) => isBox(el) && el.type !== "text";

// Finds a free spot to the right of `anchor`, moving down past anything in the way.
const findSpot = (anchor, size, occupied) => {
  const box = { x: anchor.x + anchor.width + NODE_GAP, y: anchor.y + anchor.height / 2 - size.height / 2, ...size };
  const padded = (b) => ({ x: b.x - 20, y: b.y - 20, width: b.width + 40, height: b.height + 40 });
  for (let tries = 0; tries < 40 && occupied.some((o) => boundsIntersect(padded(o), box)); tries += 1) {
    box.y += size.height + 30;
  }
  return box;
};

// Grows a shape when its new label wouldn't fit (never shrinks it).
const CHAR_WIDTH = 0.56; // average glyph width relative to font size, as in the diagram builder
const growToFit = (element, label) => {
  if (!isSizable(element) || label === element.text) return {};
  const fontSize = element.fontSize ?? 16;
  const inset = element.type === "diamond" ? 1.7 : element.type === "ellipse" || element.type === "circle" ? 1.35 : 1;
  const padding = element.type === "sticky" ? 28 : 16;
  const lines = label.split("\n");
  const longest = Math.max(...lines.map((line) => line.length), 1);

  const width = Math.max(element.width, Math.min(420, longest * fontSize * CHAR_WIDTH * inset + padding + 8));
  const textWidth = width / inset - padding;
  const rows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * fontSize * CHAR_WIDTH) / textWidth)), 0);
  const height = Math.max(element.height, rows * fontSize * 1.25 * inset + padding + 8);

  const patch = {};
  if (width > element.width + 0.5) patch.width = Math.round(width);
  if (height > element.height + 0.5) patch.height = Math.round(height);
  if (element.type === "circle" && (patch.width || patch.height)) {
    patch.width = patch.height = Math.round(Math.max(width, height));
  }
  return patch;
};

// New size for a box, keeping its centre where it was. Circles stay round.
const sizePatch = (el, width, height) => {
  let w = clamp(round(width ?? el.width), MIN_SIZE, MAX_SIZE);
  let h = clamp(round(height ?? el.height), MIN_SIZE, MAX_SIZE);
  if (el.type === "circle") w = h = Math.max(w, h);
  const c = getCenter(getBounds(el));
  return { width: w, height: h, x: round(c.x - w / 2), y: round(c.y - h / 2) };
};

// Style changes shared by updateNode and restyle.
const stylePatch = (el, action) => {
  const changes = {};
  if (action.color) Object.assign(changes, colorPatch(el.type, action.color));
  if (positive(action.fontSize) && (isBoxType(el.type) || el.text)) changes.fontSize = clamp(Math.round(action.fontSize), 8, 120);
  if (typeof action.bold === "boolean" && (isBoxType(el.type) || el.text)) changes.fontWeight = action.bold ? "bold" : "normal";
  if (typeof action.dashed === "boolean" && el.type !== "sticky" && el.type !== "text") {
    changes.dash = action.dashed ? "dashed" : "solid";
  }
  if (typeof action.arrow === "boolean" && isConnectorType(el.type)) changes.arrowEnd = action.arrow;
  return changes;
};

const isSame = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.5 : a === b);

export const planModifications = (reply, { context, elements, viewport }) => {
  const inContext = new Map(context.map((el) => [el.id, el]));
  const allById = new Map(elements.map((el) => [el.id, el]));
  const creates = [];
  const updates = new Map(); // id -> patch
  const deletes = new Set();
  const newByKey = new Map(); // model key -> created node
  const replaced = new Map(); // old id -> new id (shape changes)
  const replacements = new Map(); // new id -> the replacement element (in creates)
  let skipped = 0;
  let z = Math.floor(maxZ(elements)) + 1;

  const occupied = context.filter((el) => isBoxType(el.type)).map(getBounds);
  const contextBounds = unionBounds(occupied);
  const center = viewport ? getCenter(viewport) : { x: 0, y: 0 };

  const resolveId = (id) => replaced.get(id) ?? id;
  const live = (id) =>
    replacements.has(id) ? !deletes.has(id) : inContext.has(id) && !deletes.has(id) && !replaced.has(id);
  // The element as it will be after the changes planned so far. A shape
  // replaced earlier in this reply is edited in place (it is a new element).
  const current = (id) => replacements.get(id) ?? { ...inContext.get(id), ...updates.get(id) };
  const patch = (id, changes) => {
    if (Object.keys(changes).length === 0) return;
    if (replacements.has(id)) Object.assign(replacements.get(id), changes);
    else updates.set(id, { ...updates.get(id), ...changes });
  };
  const editable = (id) => live(id) && !current(id).locked;
  // Current IDs of the context elements (after any replacements).
  const contextIds = () => context.map((el) => resolveId(el.id));

  // An existing box (by ID) or a node created earlier in this reply (by key).
  const resolveBox = (ref) => {
    if (!ref) return null;
    if (newByKey.has(ref)) return newByKey.get(ref);
    const created = creates.find((el) => el.id === resolveId(ref));
    if (created) return created;
    const id = resolveId(ref);
    return live(id) && isBoxType(current(id).type) ? current(id) : null;
  };

  // The elements a multi-element action applies to: its ids, or every
  // matching element in the context when it names none.
  const targets = (action, accept) => {
    const named = action.ids?.length ? action.ids : action.id ? [action.id] : null;
    if (!named) return contextIds().filter((id) => editable(id) && accept(current(id))).map(current);
    const found = named.map(resolveId).filter((id) => editable(id) && accept(current(id)));
    skipped += named.length - found.length;
    return found.map(current);
  };

  // Replaces a shape with one of another type (the type can't be patched),
  // re-attaching its connectors to the new element.
  const changeShape = (el, shape) => {
    const id = randomUUID();
    const { version: _v, createdBy: _c, updatedBy: _u, ...attrs } = current(el.id);
    const next = { ...attrs, id, type: shape };
    if (shape === "circle") next.width = next.height = Math.max(next.width, next.height);
    if ((shape === "sticky") !== (el.type === "sticky")) {
      Object.assign(next, shape === "sticky" ? { fill: STICKY_COLORS[0], align: "left" } : colorPatch(shape, "white"));
      if (shape === "sticky") delete next.stroke;
      else Object.assign(next, { strokeWidth: 2, dash: "solid", align: "center" });
    }
    creates.push(next);
    replacements.set(id, next);
    deletes.add(el.id);
    updates.delete(el.id);
    replaced.set(el.id, id);

    for (const other of elements) {
      if (!isConnectorType(other.type) || deletes.has(other.id)) continue;
      const ends = {};
      if (other.sourceId === el.id) ends.sourceId = id;
      if (other.targetId === el.id) ends.targetId = id;
      patch(other.id, ends);
    }
    for (const created of creates) {
      if (created.sourceId === el.id) created.sourceId = id;
      if (created.targetId === el.id) created.targetId = id;
    }
  };

  const removeWithConnectors = (id) => {
    deletes.add(id);
    updates.delete(id);
    for (const other of [...elements, ...creates]) {
      // Ends may have been re-attached earlier in this reply.
      const ends = { ...other, ...updates.get(other.id) };
      if (isConnectorType(other.type) && (ends.sourceId === id || ends.targetId === id)) {
        deletes.add(other.id);
        updates.delete(other.id);
      }
    }
  };

  const connectorBetween = (from, to) =>
    elements.find(
      (el) =>
        isConnectorType(el.type) &&
        !deletes.has(el.id) &&
        ((el.sourceId === from && el.targetId === to) || (el.sourceId === to && el.targetId === from))
    );

  for (const action of reply.actions) {
    const before = skipped;
    let changed = false;

    switch (action.type) {
      case "addNode": {
        const label = action.label ?? "";
        if (!label || (action.key && newByKey.has(action.key))) break;
        const spec = { key: action.key ?? `new${creates.length}`, label, shape: action.shape, color: action.color };
        const size = nodeBox(spec);
        const near = resolveBox(action.near);
        const anchor = near
          ? getBounds(near)
          : contextBounds
            ? { x: contextBounds.x + contextBounds.width - size.width, y: contextBounds.y, ...size }
            : { x: center.x - size.width / 2 - NODE_GAP, y: center.y, width: 0, height: 0 };
        const spot = findSpot(anchor, size, occupied);
        const node = buildNode(spec, { id: randomUUID(), x: spot.x, y: spot.y, zIndex: z++ });
        creates.push(node);
        occupied.push(getBounds(node));
        newByKey.set(spec.key, node);
        changed = true;
        break;
      }

      case "updateNode":
      case "updateEdge": {
        let id = action.id ? resolveId(action.id) : null;
        if (!id && action.type === "updateEdge" && action.from && action.to) {
          id = connectorBetween(resolveId(action.from), resolveId(action.to))?.id ?? null;
          if (id && !inContext.has(id)) id = null;
        }
        if (!id || !editable(id)) break;
        const el = current(id);
        const changes = stylePatch(el, action);
        if (action.label !== undefined) {
          changes.text = action.label;
          Object.assign(changes, growToFit({ ...el, ...changes }, action.label));
        }
        if (positive(action.width) || positive(action.height)) {
          if (isSizable(el)) Object.assign(changes, sizePatch(el, positive(action.width), positive(action.height)));
        }
        patch(id, changes);
        changed = Object.keys(changes).length > 0;

        if (action.shape && action.shape !== el.type && SWAPPABLE_SHAPES.includes(action.shape) && SWAPPABLE_SHAPES.includes(el.type)) {
          // A replacement isn't saved yet, so its type can simply be changed again.
          if (replacements.has(id)) patch(id, { type: action.shape });
          else changeShape(el, action.shape);
          changed = true;
        }
        break;
      }

      case "restyle": {
        for (const el of targets(action, () => true)) {
          const changes = stylePatch(el, action);
          patch(el.id, changes);
          changed ||= Object.keys(changes).length > 0;
        }
        break;
      }

      case "resize": {
        const width = positive(action.width);
        const height = positive(action.height);
        const scale = positive(action.scale);
        if (!width && !height && !scale) break;
        for (const el of targets(action, isSizable)) {
          patch(el.id, sizePatch(el, width ?? (scale ? el.width * scale : undefined), height ?? (scale ? el.height * scale : undefined)));
          changed = true;
        }
        break;
      }

      case "matchSize": {
        const list = targets(action, isSizable);
        if (list.length < 2) break;
        const pick = { smallest: Math.min, largest: Math.max }[action.size] ?? null;
        const measure = (key) =>
          pick ? pick(...list.map((el) => el[key])) : list.reduce((sum, el) => sum + el[key], 0) / list.length;
        const width = action.dimension === "height" ? undefined : measure("width");
        const height = action.dimension === "width" ? undefined : measure("height");
        for (const el of list) patch(el.id, sizePatch(el, width, height));
        changed = true;
        break;
      }

      case "align": {
        const list = targets(action, isBox);
        if (list.length < 2 || !action.alignTo) break;
        const box = unionBounds(list.map(getBounds));
        for (const el of list) {
          const b = getBounds(el);
          const moves = {
            left: { x: box.x },
            right: { x: box.x + box.width - b.width },
            centerX: { x: box.x + box.width / 2 - b.width / 2 },
            top: { y: box.y },
            bottom: { y: box.y + box.height - b.height },
            centerY: { y: box.y + box.height / 2 - b.height / 2 },
          }[action.alignTo];
          if (!moves) break;
          patch(el.id, Object.fromEntries(Object.entries(moves).map(([k, v]) => [k, round(v)])));
          changed = true;
        }
        break;
      }

      case "distribute": {
        const list = targets(action, isBox);
        if (list.length < 3) break;
        const horizontal = action.axis !== "vertical";
        const [pos, size] = horizontal ? ["x", "width"] : ["y", "height"];
        const sorted = [...list].sort((a, b) => getCenter(getBounds(a))[pos] - getCenter(getBounds(b))[pos]);
        const first = getBounds(sorted[0]);
        const last = getBounds(sorted[sorted.length - 1]);
        const span = last[pos] + last[size] - first[pos];
        const gap = (span - sorted.reduce((sum, el) => sum + getBounds(el)[size], 0)) / (sorted.length - 1);
        let cursor = first[pos];
        for (const el of sorted) {
          patch(el.id, { [pos]: round(cursor) });
          cursor += getBounds(el)[size] + Math.max(gap, 20);
        }
        changed = true;
        break;
      }

      case "removeNode": {
        const id = action.id ? resolveId(action.id) : null;
        if (!id || !editable(id)) break;
        removeWithConnectors(id);
        changed = true;
        break;
      }

      case "addEdge": {
        const source = resolveBox(action.from);
        const target = resolveBox(action.to);
        if (!source || !target || source.id === target.id || connectorBetween(source.id, target.id)) break;
        // Just below the lower of the two shapes, so it doesn't cover them.
        const zIndex = Math.min(source.zIndex ?? z, target.zIndex ?? z) - 0.5;
        creates.push(
          connectorElement({ id: randomUUID(), source, target, label: action.label, dashed: action.dashed === true, zIndex })
        );
        changed = true;
        break;
      }

      case "removeEdge": {
        let id = null;
        if (action.id && isConnectorType(inContext.get(action.id)?.type)) id = action.id;
        else if (action.from && action.to) {
          const found = connectorBetween(resolveId(action.from), resolveId(action.to));
          if (found && (inContext.has(found.sourceId) || inContext.has(found.targetId))) id = found.id;
        }
        if (!id || deletes.has(id)) break;
        deletes.add(id);
        updates.delete(id);
        changed = true;
        break;
      }

      default:
        break;
    }

    // An action that changed nothing (and wasn't already counted) is skipped.
    if (!changed && skipped === before) skipped += 1;
  }

  // Drop updates that change nothing, and updates of deleted elements.
  const effective = [];
  for (const [id, changes] of updates) {
    const el = allById.get(id);
    if (!el || deletes.has(id)) continue;
    const real = Object.fromEntries(Object.entries(changes).filter(([key, value]) => !isSame(value, el[key])));
    if (Object.keys(real).length > 0) effective.push({ id, patch: real });
  }

  return {
    creates: creates.filter((el) => !deletes.has(el.id)),
    updates: effective,
    deletes: [...deletes].filter((id) => allById.has(id)),
    skipped,
  };
};
