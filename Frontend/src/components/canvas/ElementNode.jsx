import { memo, useMemo } from "react";
import { Group } from "react-konva";
import { can } from "@shared/permissions.js";
import { BOX_TYPES, isConnectorType, isPointType } from "@shared/elements.js";
import { connectorPoints, isAttachedConnector } from "@shared/geometry.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { selectIds } from "../../canvas/commands.js";
import { beginDrag, moveDrag, endDrag } from "../../canvas/gestures.js";
import ShapeBody, { LinearShape } from "./ShapeBody.jsx";

const handleSelect = (event, id) => {
  if (event.evt.button > 0) return;
  const { selectedIds } = useBoardStore.getState();
  const additive = event.evt.shiftKey;

  if (additive && selectedIds.includes(id)) {
    useBoardStore.getState().setSelection(selectedIds.filter((s) => s !== id));
  } else if (additive || !selectedIds.includes(id)) {
    selectIds([id], { additive });
  }
};

const startEditing = (element, editable) => {
  if (editable && BOX_TYPES.includes(element.type) && !element.locked) {
    useUiStore.getState().setEditingId(element.id);
  }
};

// A connector with at least one end attached: its points follow the attached
// elements, so it subscribes to them too.
const AttachedConnector = memo(function AttachedConnector({ element, selected, opacity, interactive }) {
  const source = useBoardStore((s) => (element.sourceId ? s.elements[element.sourceId] : undefined));
  const target = useBoardStore((s) => (element.targetId ? s.elements[element.targetId] : undefined));

  const points = useMemo(
    () => connectorPoints(element, { [element.sourceId]: source, [element.targetId]: target }),
    [element, source, target]
  );

  return (
    <Group
      id={element.id}
      name="element"
      opacity={opacity}
      onPointerDown={interactive ? (e) => handleSelect(e, element.id) : undefined}
    >
      <LinearShape element={element} points={points} selected={selected} />
    </Group>
  );
});

function ElementNode({ id }) {
  const element = useBoardStore((s) => s.elements[id]);
  const selected = useBoardStore((s) => s.selectedIds.includes(id));
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const tool = useUiStore((s) => s.tool);
  const editing = useUiStore((s) => s.editingId === id);
  const erasing = useUiStore((s) => s.erasingIds.includes(id));

  if (!element) return null;

  const interactive = tool === "select";
  const opacity = (element.opacity ?? 1) * (erasing ? 0.25 : 1);

  if (isConnectorType(element.type) && isAttachedConnector(element)) {
    return <AttachedConnector element={element} selected={selected} opacity={opacity} interactive={interactive} />;
  }

  return (
    <Group
      id={id}
      name="element"
      x={element.x}
      y={element.y}
      rotation={element.rotation ?? 0}
      opacity={opacity}
      draggable={interactive && editable && !element.locked}
      onPointerDown={interactive ? (e) => handleSelect(e, id) : undefined}
      onDragStart={(e) => beginDrag(id, e.evt.shiftKey)}
      onDragMove={(e) => moveDrag(e.target)}
      onDragEnd={(e) => endDrag(e.target)}
      onDblClick={interactive ? () => startEditing(element, editable) : undefined}
      onDblTap={interactive ? () => startEditing(element, editable) : undefined}
    >
      <ShapeBody element={element} hideText={editing} selected={selected && isPointType(element.type)} />
    </Group>
  );
}

export default memo(ElementNode);
