import { useMemo, useRef } from "react";
import { Layer } from "react-konva";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { CULL_THRESHOLD, sameIds, viewRect, visibleIds } from "../../canvas/culling.js";
import ElementNode from "./ElementNode.jsx";

export const ELEMENTS_LAYER = "elements";

// The board's elements. Large boards mount only what is on or near the
// screen; small boards, and PNG export, draw everything.
export default function ElementsLayer() {
  const order = useBoardStore((s) => s.order);
  const elements = useBoardStore((s) => s.elements);
  const selectedIds = useBoardStore((s) => s.selectedIds);
  const viewport = useUiStore((s) => s.viewport);
  const stageSize = useUiStore((s) => s.stageSize);
  const editingId = useUiStore((s) => s.editingId);
  const renderAll = useUiStore((s) => s.renderAll);
  const previous = useRef(order);

  const ids = useMemo(() => {
    if (renderAll || order.length < CULL_THRESHOLD) return order;

    const keep = new Set(selectedIds);
    if (editingId) keep.add(editingId);
    const next = visibleIds(order, elements, viewRect(viewport, stageSize), keep);

    // Keep the same array while the visible set is unchanged, so the layer
    // does not re-render on every frame of a pan.
    if (sameIds(next, previous.current)) return previous.current;
    previous.current = next;
    return next;
  }, [order, elements, selectedIds, editingId, viewport, stageSize, renderAll]);

  return (
    <Layer name={ELEMENTS_LAYER}>
      {ids.map((id) => (
        <ElementNode key={id} id={id} />
      ))}
    </Layer>
  );
}
