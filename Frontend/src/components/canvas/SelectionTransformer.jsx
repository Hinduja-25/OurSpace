import { useEffect, useRef } from "react";
import { Transformer } from "react-konva";
import { can } from "@shared/permissions.js";
import { isConnectorType } from "@shared/elements.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { commitTransform } from "../../canvas/gestures.js";
import { ELEMENTS_LAYER } from "./ElementsLayer.jsx";

const ACCENT = "#3b6cf6";

// Resize and rotate handles around the selected elements.
// Lines and arrows are moved, not transformed, so they are excluded.
export default function SelectionTransformer() {
  const ref = useRef(null);
  const selectedIds = useBoardStore((s) => s.selectedIds);
  const elements = useBoardStore((s) => s.elements);
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const tool = useUiStore((s) => s.tool);
  const editingId = useUiStore((s) => s.editingId);

  const transformable = editable && tool === "select" && !editingId
    ? selectedIds.map((id) => elements[id]).filter((el) => el && !el.locked && !isConnectorType(el.type))
    : [];

  const keepRatio = transformable.length > 0 && transformable.every((el) => el.type === "circle");
  const key = transformable.map((el) => el.id).join(",");

  useEffect(() => {
    const transformer = ref.current;
    if (!transformer) return;

    // Element nodes are direct children of the elements layer, so only that
    // layer's children are searched (not every shape on a large board).
    const layer = transformer.getStage().findOne(`.${ELEMENTS_LAYER}`);
    const ids = new Set(key ? key.split(",") : []);
    const nodes = ids.size && layer ? layer.getChildren((node) => ids.has(node.id())) : [];

    transformer.nodes(nodes);
    transformer.getLayer()?.batchDraw();
  }, [key, elements]);

  return (
    <Transformer
      ref={ref}
      rotateEnabled
      flipEnabled={false}
      ignoreStroke
      keepRatio={keepRatio}
      rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
      rotationSnapTolerance={4}
      anchorSize={8}
      anchorCornerRadius={2}
      anchorStroke={ACCENT}
      borderStroke={ACCENT}
      padding={2}
      boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 5 || Math.abs(newBox.height) < 5 ? oldBox : newBox)}
      onTransformEnd={() => commitTransform(ref.current.nodes())}
    />
  );
}
