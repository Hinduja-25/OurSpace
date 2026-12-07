import { useCallback, useEffect, useRef, useState } from "react";
import Konva from "konva";
import { Stage, Layer, Rect, Line, Group } from "react-konva";
import { can } from "@shared/permissions.js";
import { boundsIntersect } from "@shared/geometry.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { createElements, deleteElements, selectIds } from "../../canvas/commands.js";
import { createLongPress } from "../../canvas/longPress.js";
import { buildElement, connectorsAttachedTo, elementBounds, maxZ, snap, topmostBoxAt } from "../../canvas/elementUtils.js";
import { measureTextHeight } from "../../canvas/textMeasure.js";
import { zoomAt } from "../../canvas/viewport.js";
import { fitToContent } from "../../canvas/viewActions.js";
import { createId } from "../../lib/id.js";
import ElementsLayer from "./ElementsLayer.jsx";
import GridLayer from "./GridLayer.jsx";
import SelectionTransformer from "./SelectionTransformer.jsx";
import TextEditor from "./TextEditor.jsx";
import ShapeBody, { LinearShape } from "./ShapeBody.jsx";
import CursorsLayer from "./CursorsLayer.jsx";
import GhostLayer from "./GhostLayer.jsx";
import { sendCursor, hideCursor } from "../../realtime/boardSession.js";
import { setStage } from "../../canvas/stage.js";

const ACCENT = "#3b6cf6";

// A drag starts only after the pointer moves a few pixels, so a tap or a
// long press with a slightly moving finger does not nudge the element.
Konva.dragDistance = 4;
const SHAPE_TOOLS = new Set(["rectangle", "circle", "ellipse", "diamond", "sticky", "text"]);
const DEFAULT_SIZES = {
  rectangle: [160, 90],
  circle: [100, 100],
  ellipse: [160, 100],
  diamond: [140, 110],
  sticky: [200, 200],
  text: [240, 0],
};

const CURSORS = {
  select: "default",
  hand: "grab",
  eraser: "cell",
};

const normalizeRect = (a, b) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});

// Rectangle drawn by a shape tool; circles stay round.
const shapeRect = (tool, start, end) => {
  if (tool !== "circle") return normalizeRect(start, end);
  const size = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  return {
    x: end.x < start.x ? start.x - size : start.x,
    y: end.y < start.y ? start.y - size : start.y,
    width: size,
    height: size,
  };
};

// Preview of the element being drawn, before it is created.
function Draft({ draft, style }) {
  if (!draft) return null;

  if (draft.type === "marquee") {
    return (
      <Rect {...draft.rect} fill={ACCENT} opacity={0.08} stroke={ACCENT} strokeWidth={1} strokeScaleEnabled={false} />
    );
  }

  if (draft.type === "pen") {
    return (
      <Line
        points={draft.points}
        stroke={style.stroke}
        strokeWidth={style.strokeWidth}
        tension={0.4}
        lineCap="round"
        lineJoin="round"
        listening={false}
      />
    );
  }

  if (draft.type === "connector") {
    const element = buildElement({ id: "draft", type: draft.tool, x: 0, y: 0, points: draft.points, style, zIndex: 0 });
    return <LinearShape element={element} points={draft.points} />;
  }

  return null;
}


export default function BoardCanvas() {
  const containerRef = useRef(null);
  const stageRef = useRef(null);
  const gesture = useRef(null);
  const pinch = useRef(null);
  const fitted = useRef(false);
  const longPress = useRef(null);
  const [draft, setDraft] = useState(null);

  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const tool = useUiStore((s) => s.tool);
  const viewport = useUiStore((s) => s.viewport);
  const stageSize = useUiStore((s) => s.stageSize);
  const spacePanning = useUiStore((s) => s.spacePanning);
  const showGrid = useUiStore((s) => s.showGrid);
  const style = useUiStore((s) => s.style);

  const panning = tool === "hand" || spacePanning;

  // Shares the stage with features outside this component (PNG export).
  const attachStage = useCallback((node) => {
    stageRef.current = node;
    setStage(node);
  }, []);

  // Track the container size.
  useEffect(() => {
    const container = containerRef.current;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      useUiStore.getState().setStageSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Show the whole board once, when it first has a size.
  useEffect(() => {
    if (!fitted.current && stageSize.width > 0) {
      fitted.current = true;
      fitToContent({ maxScale: 1 });
    }
  }, [stageSize.width]);

  useEffect(() => () => longPress.current?.cancel(), []);

  // Cancel an in-progress gesture when the tool changes.
  useEffect(() => {
    longPress.current?.cancel();
    gesture.current = null;
    setDraft(null);
    useUiStore.getState().setErasingIds([]);
  }, [tool]);

  const worldPointer = () => stageRef.current.getRelativePointerPosition();

  const eraseAt = () => {
    const stage = stageRef.current;
    const shape = stage.getIntersection(stage.getPointerPosition());
    let node = shape;
    while (node && !node.hasName("element")) node = node.getParent();
    if (!node) return;

    const element = useBoardStore.getState().elements[node.id()];
    if (!element || element.locked || gesture.current.ids.has(element.id)) return;

    gesture.current.ids.add(element.id);
    useUiStore.getState().setErasingIds([...gesture.current.ids]);
  };

  const finishCreate = (element, { edit = false } = {}) => {
    if (!createElements([element])) return;
    useBoardStore.getState().setSelection([element.id]);
    useUiStore.getState().setTool("select");
    if (edit) useUiStore.getState().setEditingId(element.id);
  };

  // Opens the context menu at a screen point for whatever is under it. An
  // element that is not selected becomes the selection; empty canvas clears it.
  const openMenu = (target, clientX, clientY) => {
    const stage = stageRef.current;
    let node = target;
    while (node && node !== stage && !node.hasName("element")) node = node.getParent();

    if (node && node !== stage) {
      if (node.isDragging()) node.stopDrag();
      const id = node.id();
      if (!useBoardStore.getState().selectedIds.includes(id)) selectIds([id]);
    } else {
      useBoardStore.getState().clearSelection();
    }

    gesture.current = null;
    setDraft(null);
    const rect = containerRef.current.getBoundingClientRect();
    useUiStore.getState().openContextMenu({ x: clientX - rect.left, y: clientY - rect.top });
  };

  if (!longPress.current) {
    longPress.current = createLongPress((press) => {
      // A finger that is already dragging something is moving it, not pressing.
      if (Konva.isDragging() || pinch.current) return;
      openMenu(press.target, press.clientX, press.clientY);
    });
  }

  // Right-click (mouse) opens the menu; on touch screens a long press does.
  const handleContextMenu = (event) => {
    event.evt.preventDefault();
    if (event.evt.pointerType && event.evt.pointerType !== "mouse") return;
    if (longPress.current.recentlyFired() || tool !== "select") return;
    openMenu(event.target, event.evt.clientX, event.evt.clientY);
  };

  const handlePointerDown = (event) => {
    useUiStore.getState().closeContextMenu();
    if (panning || pinch.current) return;
    if (tool === "select" && event.evt.pointerType !== "mouse") {
      longPress.current.start({ target: event.target, clientX: event.evt.clientX, clientY: event.evt.clientY });
    }
    if (event.evt.pointerType === "mouse" && event.evt.button !== 0) return;

    const stage = stageRef.current;
    const point = worldPointer();
    const { snapToGrid } = useUiStore.getState();
    const snapped = { x: snap(point.x, snapToGrid), y: snap(point.y, snapToGrid) };

    if (tool === "select") {
      if (event.target !== stage) return;
      if (!event.evt.shiftKey) useBoardStore.getState().clearSelection();
      gesture.current = { type: "marquee", start: point, additive: event.evt.shiftKey };
      return;
    }

    if (!editable) return;

    if (tool === "pen") {
      gesture.current = { type: "pen", points: [point.x, point.y] };
      setDraft({ type: "pen", points: [point.x, point.y] });
    } else if (tool === "eraser") {
      gesture.current = { type: "eraser", ids: new Set() };
      eraseAt();
    } else if (tool === "line" || tool === "arrow") {
      const { order: ids, elements } = useBoardStore.getState();
      gesture.current = {
        type: "connector",
        tool,
        start: snapped,
        end: snapped,
        sourceId: topmostBoxAt(point, ids, elements),
      };
    } else if (SHAPE_TOOLS.has(tool)) {
      gesture.current = { type: "shape", tool, start: snapped, end: snapped, dragged: false };
    }
  };

  const handlePointerMove = (event) => {
    longPress.current.move(event.evt.clientX, event.evt.clientY);
    const point = worldPointer();
    if (point) sendCursor(point);

    const g = gesture.current;
    if (!g || pinch.current) return;
    const { snapToGrid, viewport: vp } = useUiStore.getState();
    const snapped = { x: snap(point.x, snapToGrid), y: snap(point.y, snapToGrid) };

    if (g.type === "marquee") {
      g.rect = normalizeRect(g.start, point);
      setDraft({ type: "marquee", rect: g.rect });
    } else if (g.type === "pen") {
      const n = g.points.length;
      if (Math.hypot(point.x - g.points[n - 2], point.y - g.points[n - 1]) >= 2 / vp.scale) {
        g.points.push(Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10);
        setDraft({ type: "pen", points: [...g.points] });
      }
    } else if (g.type === "eraser") {
      eraseAt();
    } else if (g.type === "connector") {
      g.end = snapped;
      setDraft({ type: "connector", tool: g.tool, points: [g.start.x, g.start.y, g.end.x, g.end.y] });
    } else if (g.type === "shape") {
      g.end = snapped;
      g.dragged ||= Math.hypot(snapped.x - g.start.x, snapped.y - g.start.y) > 4 / vp.scale;
      if (g.dragged) setDraft({ type: "shape", tool: g.tool, rect: shapeRect(g.tool, g.start, g.end) });
    }
  };

  const handlePointerUp = () => {
    longPress.current.cancel();
    const g = gesture.current;
    gesture.current = null;
    setDraft(null);
    if (!g) return;

    const { elements, order: ids } = useBoardStore.getState();
    const { style: currentStyle } = useUiStore.getState();
    const zIndex = maxZ(elements) + 1;

    if (g.type === "marquee") {
      if (!g.rect || g.rect.width < 3 || g.rect.height < 3) return;
      const hits = ids.filter((id) => boundsIntersect(elementBounds(elements[id], elements), g.rect));
      selectIds(hits, { additive: g.additive });
      return;
    }

    if (g.type === "pen") {
      const [x0, y0] = g.points;
      const points = g.points.length >= 4 ? g.points : [...g.points, x0 + 0.1, y0 + 0.1];
      const relative = points.map((v, i) => Math.round((v - (i % 2 === 0 ? x0 : y0)) * 10) / 10);
      createElements([
        buildElement({ id: createId(), type: "freehand", x: x0, y: y0, points: relative, style: currentStyle, zIndex }),
      ]);
      return;
    }

    if (g.type === "eraser") {
      const erased = [...g.ids];
      useUiStore.getState().setErasingIds([]);
      if (erased.length > 0) deleteElements([...erased, ...connectorsAttachedTo(erased, elements)]);
      return;
    }

    if (g.type === "connector") {
      const { start, end } = g;
      if (Math.hypot(end.x - start.x, end.y - start.y) < 6) return;

      let targetId = topmostBoxAt(end, ids, elements);
      if (targetId === g.sourceId) targetId = null;

      finishCreate(
        buildElement({
          id: createId(),
          type: g.tool,
          x: start.x,
          y: start.y,
          points: [0, 0, end.x - start.x, end.y - start.y],
          style: currentStyle,
          zIndex,
          extra: { sourceId: g.sourceId ?? null, targetId },
        })
      );
      return;
    }

    if (g.type === "shape") {
      let rect;
      if (g.dragged) {
        rect = shapeRect(g.tool, g.start, g.end);
      } else {
        const [w, h] = DEFAULT_SIZES[g.tool];
        rect = g.tool === "text" ? { x: g.start.x, y: g.start.y, width: w, height: h } : { x: g.start.x - w / 2, y: g.start.y - h / 2, width: w, height: h };
      }

      if (g.tool === "text") {
        rect.width = Math.max(rect.width, 40);
        rect.height = measureTextHeight({ text: "", fontSize: currentStyle.fontSize, fontWeight: currentStyle.fontWeight, width: rect.width });
      }

      finishCreate(buildElement({ id: createId(), type: g.tool, ...rect, style: currentStyle, zIndex }), {
        edit: g.tool === "text" || g.tool === "sticky",
      });
    }
  };

  // Double-click on empty canvas adds text there.
  const handleDoubleClick = (event) => {
    if (tool !== "select" || !editable || event.target !== stageRef.current) return;
    const point = worldPointer();
    const { style: currentStyle, snapToGrid } = useUiStore.getState();
    const width = 240;
    finishCreate(
      buildElement({
        id: createId(),
        type: "text",
        x: snap(point.x, snapToGrid),
        y: snap(point.y, snapToGrid),
        width,
        height: measureTextHeight({ text: "", fontSize: currentStyle.fontSize, width }),
        style: currentStyle,
        zIndex: maxZ(useBoardStore.getState().elements) + 1,
      }),
      { edit: true }
    );
  };

  // Ctrl/Cmd + wheel (and trackpad pinch) zooms; plain wheel pans.
  const handleWheel = (event) => {
    event.evt.preventDefault();
    useUiStore.getState().closeContextMenu();
    const { viewport: vp, setViewport } = useUiStore.getState();

    if (event.evt.ctrlKey || event.evt.metaKey) {
      const pointer = stageRef.current.getPointerPosition();
      const factor = Math.exp(-event.evt.deltaY * 0.0025);
      setViewport(zoomAt(vp, pointer, vp.scale * factor));
    } else {
      const dx = event.evt.shiftKey ? event.evt.deltaY : event.evt.deltaX;
      const dy = event.evt.shiftKey ? 0 : event.evt.deltaY;
      setViewport({ ...vp, x: vp.x - dx, y: vp.y - dy });
    }
  };

  // Two-finger pinch to zoom and pan on touch screens.
  const handleTouchMove = (event) => {
    const touches = event.evt.touches;
    if (touches.length !== 2) return;
    event.evt.preventDefault();
    longPress.current.cancel();

    gesture.current = null;
    setDraft(null);
    stageRef.current.stopDrag();

    const rect = containerRef.current.getBoundingClientRect();
    const p1 = { x: touches[0].clientX - rect.left, y: touches[0].clientY - rect.top };
    const p2 = { x: touches[1].clientX - rect.left, y: touches[1].clientY - rect.top };
    const centerPoint = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const distance = Math.hypot(p2.x - p1.x, p2.y - p1.y);

    if (!pinch.current) {
      pinch.current = { distance, center: centerPoint };
      return;
    }

    const { viewport: vp, setViewport } = useUiStore.getState();
    const zoomed = zoomAt(vp, centerPoint, vp.scale * (distance / pinch.current.distance));
    setViewport({
      ...zoomed,
      x: zoomed.x + centerPoint.x - pinch.current.center.x,
      y: zoomed.y + centerPoint.y - pinch.current.center.y,
    });
    pinch.current = { distance, center: centerPoint };
  };

  const handleTouchEnd = (event) => {
    if (event.evt.touches.length < 2) pinch.current = null;
  };

  const syncStagePosition = (event) => {
    if (event.target !== stageRef.current) return;
    const { viewport: vp, setViewport } = useUiStore.getState();
    setViewport({ ...vp, x: event.target.x(), y: event.target.y() });
  };

  const cursor = panning ? "grab" : (CURSORS[tool] ?? (editable ? "crosshair" : "default"));

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 touch-none select-none bg-canvas"
      style={{ cursor }}
      onPointerLeave={hideCursor}
    >
      {stageSize.width > 0 && (
        <Stage
          ref={attachStage}
          width={stageSize.width}
          height={stageSize.height}
          x={viewport.x}
          y={viewport.y}
          scaleX={viewport.scale}
          scaleY={viewport.scale}
          draggable={panning}
          onDragMove={syncStagePosition}
          onDragEnd={syncStagePosition}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDblClick={handleDoubleClick}
          onDblTap={handleDoubleClick}
          onWheel={handleWheel}
          onContextMenu={handleContextMenu}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {showGrid && <GridLayer viewport={viewport} size={stageSize} />}
          <ElementsLayer />
          <Layer name="export-hidden">
            <SelectionTransformer />
            {draft?.type !== "shape" && <Draft draft={draft} style={style} />}
            {draft?.type === "shape" && (
              <Group x={draft.rect.x} y={draft.rect.y} opacity={0.7} listening={false}>
                <ShapeBody
                  element={buildElement({
                    id: "draft",
                    type: draft.tool,
                    x: 0,
                    y: 0,
                    width: draft.rect.width,
                    height: Math.max(draft.rect.height, draft.tool === "text" ? style.fontSize * 1.25 : 0),
                    style,
                    zIndex: 0,
                  })}
                />
              </Group>
            )}
          </Layer>
          <GhostLayer scale={viewport.scale} />
          <CursorsLayer scale={viewport.scale} />
        </Stage>
      )}
      <TextEditor />
    </div>
  );
}
