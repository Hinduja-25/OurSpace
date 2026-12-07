import { useMemo } from "react";
import { Layer, Group, Rect } from "react-konva";
import { isConnectorType } from "@shared/elements.js";
import { connectorPoints, isAttachedConnector } from "@shared/geometry.js";
import { useAiStore } from "../../stores/aiStore.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { previewElementsById } from "../../canvas/ai.js";
import { elementBounds } from "../../canvas/elementUtils.js";
import ShapeBody, { LinearShape } from "./ShapeBody.jsx";

const ACCENT = "#3b6cf6";
const DANGER = "#ef4444";
const GHOST_OPACITY = 0.6;

function Ghost({ element, byId }) {
  if (isConnectorType(element.type) && isAttachedConnector(element)) {
    return <LinearShape element={element} points={connectorPoints(element, byId)} />;
  }
  return (
    <Group x={element.x} y={element.y} rotation={element.rotation ?? 0}>
      <ShapeBody element={element} />
    </Group>
  );
}

// Outline drawn around a proposed change.
function Outline({ bounds, color, scale, fill }) {
  const pad = 6 / scale;
  return (
    <Rect
      x={bounds.x - pad}
      y={bounds.y - pad}
      width={bounds.width + pad * 2}
      height={bounds.height + pad * 2}
      stroke={color}
      strokeWidth={1.5}
      strokeScaleEnabled={false}
      dash={[6, 4]}
      cornerRadius={4 / scale}
      fill={fill}
    />
  );
}

/**
 * The AI's proposal, drawn over the board until the user applies or discards
 * it: new and moved elements as translucent ghosts, removals outlined in red.
 * Not interactive and left out of exports.
 */
export default function GhostLayer({ scale }) {
  const preview = useAiStore((s) => s.preview);
  const elements = useBoardStore((s) => s.elements);

  const ghosts = useMemo(() => {
    if (!preview) return null;
    const after = previewElementsById(preview, elements);
    const changedIds = new Set(preview.updates.map((u) => u.id));

    // Existing connectors attached to moved shapes move with them.
    const followers = Object.values(elements).filter(
      (el) =>
        isConnectorType(el.type) &&
        !changedIds.has(el.id) &&
        after[el.id] &&
        (changedIds.has(el.sourceId) || changedIds.has(el.targetId))
    );

    const shown = [
      ...followers,
      ...preview.updates.map((u) => after[u.id]).filter(Boolean),
      ...preview.creates,
    ].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    const deleted = preview.deletes.map((id) => elements[id]).filter(Boolean);
    return { after, shown, deleted };
  }, [preview, elements]);

  if (!ghosts) return null;

  return (
    <Layer name="export-hidden" listening={false}>
      {ghosts.deleted.map((el) => (
        <Outline key={`del-${el.id}`} bounds={elementBounds(el, elements)} color={DANGER} fill="rgba(239,68,68,0.08)" scale={scale} />
      ))}
      <Group opacity={GHOST_OPACITY}>
        {ghosts.shown.map((el) => (
          <Ghost key={el.id} element={el} byId={ghosts.after} />
        ))}
      </Group>
      {/* A new diagram gets one frame; individual changes get one each. */}
      {preview.kind === "insert" && preview.bounds ? (
        <Outline bounds={preview.bounds} color={ACCENT} scale={scale} />
      ) : (
        ghosts.shown
          .filter((el) => !isConnectorType(el.type))
          .map((el) => <Outline key={`out-${el.id}`} bounds={elementBounds(el, ghosts.after)} color={ACCENT} scale={scale} />)
      )}
    </Layer>
  );
}
