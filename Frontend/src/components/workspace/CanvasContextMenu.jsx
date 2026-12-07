import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  BringToFront,
  Copy,
  Group,
  LayoutTemplate,
  Lock,
  LockOpen,
  Maximize,
  MousePointerSquareDashed,
  ScanSearch,
  SendToBack,
  Trash2,
  Ungroup,
} from "lucide-react";
import { can } from "@shared/permissions.js";
import { unionBounds } from "@shared/geometry.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import {
  deleteSelected,
  duplicateSelected,
  groupSelected,
  layerSelected,
  selectAll,
  setLockedSelected,
  ungroupSelected,
} from "../../canvas/commands.js";
import { fitToContent } from "../../canvas/viewActions.js";
import { fitBounds } from "../../canvas/viewport.js";
import { elementBounds } from "../../canvas/elementUtils.js";
import { MenuItem } from "../ui/Menu.jsx";

const EDGE = 8;

const zoomToSelection = () => {
  const { selectedIds, elements } = useBoardStore.getState();
  const { stageSize, setViewport } = useUiStore.getState();
  const bounds = unionBounds(selectedIds.filter((id) => elements[id]).map((id) => elementBounds(elements[id], elements)));
  if (bounds) setViewport(fitBounds(bounds, stageSize, { maxScale: 2 }));
};

const Separator = () => <div className="my-1 h-px bg-zinc-100" role="separator" />;

// Right-click (or long-press) menu for the canvas and the selected elements.
export default function CanvasContextMenu() {
  const position = useUiStore((s) => s.contextMenu);
  const close = useUiStore((s) => s.closeContextMenu);
  const stageSize = useUiStore((s) => s.stageSize);
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const selection = useBoardStore(useShallow((s) => s.selectedIds.map((id) => s.elements[id]).filter(Boolean)));
  const isEmpty = useBoardStore((s) => s.order.length === 0);
  const ref = useRef(null);
  const [placed, setPlaced] = useState(null);

  // Keeps the menu inside the canvas area.
  useLayoutEffect(() => {
    if (!position || !ref.current) {
      setPlaced(null);
      return;
    }
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    setPlaced({
      x: Math.max(EDGE, Math.min(position.x, stageSize.width - w - EDGE)),
      y: Math.max(EDGE, Math.min(position.y, stageSize.height - h - EDGE)),
    });
  }, [position, stageSize]);

  useEffect(() => {
    if (!position) return undefined;

    const onPointer = (e) => {
      if (!ref.current?.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };

    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    ref.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [position, close]);

  if (!position) return null;

  const hasSelection = selection.length > 0;
  const allLocked = hasSelection && selection.every((el) => el.locked);
  const anyGrouped = selection.some((el) => el.groupId);

  // Runs an action, then closes the menu.
  const run = (action) => () => {
    action();
    close();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={hasSelection ? "Selection actions" : "Canvas actions"}
      className="absolute z-40 min-w-52 rounded-md border border-zinc-200 bg-white py-1 shadow-lg"
      style={{ left: placed?.x ?? position.x, top: placed?.y ?? position.y, visibility: placed ? "visible" : "hidden" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {hasSelection ? (
        <>
          {editable && (
            <>
              <MenuItem icon={Copy} onClick={run(duplicateSelected)}>
                Duplicate
              </MenuItem>
              <MenuItem icon={BringToFront} onClick={run(() => layerSelected("front"))}>
                Bring to front
              </MenuItem>
              <MenuItem icon={SendToBack} onClick={run(() => layerSelected("back"))}>
                Send to back
              </MenuItem>
              {anyGrouped ? (
                <MenuItem icon={Ungroup} onClick={run(ungroupSelected)}>
                  Ungroup
                </MenuItem>
              ) : (
                selection.length > 1 && (
                  <MenuItem icon={Group} onClick={run(groupSelected)}>
                    Group
                  </MenuItem>
                )
              )}
              <MenuItem icon={allLocked ? LockOpen : Lock} onClick={run(() => setLockedSelected(!allLocked))}>
                {allLocked ? "Unlock" : "Lock"}
              </MenuItem>
              <Separator />
            </>
          )}
          <MenuItem icon={ScanSearch} onClick={run(zoomToSelection)}>
            Zoom to selection
          </MenuItem>
          {editable && (
            <>
              <Separator />
              <MenuItem icon={Trash2} danger onClick={run(deleteSelected)}>
                Delete
              </MenuItem>
            </>
          )}
        </>
      ) : (
        <>
          <MenuItem icon={MousePointerSquareDashed} disabled={isEmpty} onClick={run(selectAll)}>
            Select all
          </MenuItem>
          <MenuItem icon={Maximize} onClick={run(() => fitToContent())}>
            Fit to screen
          </MenuItem>
          {editable && (
            <MenuItem icon={LayoutTemplate} onClick={run(() => useUiStore.getState().setTemplatesOpen(true))}>
              Add a template
            </MenuItem>
          )}
        </>
      )}
    </div>
  );
}
