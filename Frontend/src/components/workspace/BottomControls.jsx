import { Undo2, Redo2, ZoomIn, ZoomOut, Maximize, Grid3x3, Magnet } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { undo, redo } from "../../canvas/commands.js";
import { zoomIn, zoomOut, resetZoom, fitToContent } from "../../canvas/viewActions.js";

const Divider = () => <div className="mx-0.5 h-5 w-px bg-zinc-200" />;

export default function BottomControls() {
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const canUndo = useUiStore((s) => s.canUndo);
  const canRedo = useUiStore((s) => s.canRedo);
  const scale = useUiStore((s) => s.viewport.scale);
  const showGrid = useUiStore((s) => s.showGrid);
  const snapToGrid = useUiStore((s) => s.snapToGrid);
  const toggleGrid = useUiStore((s) => s.toggleGrid);
  const toggleSnap = useUiStore((s) => s.toggleSnap);

  return (
    <div className="panel absolute left-3 top-3 z-20 flex items-center gap-0.5 p-1 md:bottom-3 md:top-auto">
      {editable && (
        <>
          <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 className="h-4 w-4" />
          </button>
          <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 className="h-4 w-4" />
          </button>
          <Divider />
        </>
      )}

      <button type="button" className="icon-btn" onClick={zoomOut} title="Zoom out (Ctrl+-)" aria-label="Zoom out">
        <ZoomOut className="h-4 w-4" />
      </button>
      <button
        type="button"
        className="h-9 min-w-14 rounded-md px-1 text-xs font-medium tabular-nums text-zinc-700 hover:bg-zinc-100"
        onClick={resetZoom}
        title="Reset zoom (Ctrl+0)"
        aria-label={`Zoom ${Math.round(scale * 100)}%, reset to 100%`}
      >
        {Math.round(scale * 100)}%
      </button>
      <button type="button" className="icon-btn" onClick={zoomIn} title="Zoom in (Ctrl+=)" aria-label="Zoom in">
        <ZoomIn className="h-4 w-4" />
      </button>
      <button type="button" className="icon-btn" onClick={() => fitToContent()} title="Fit to screen (Shift+1)" aria-label="Fit to screen">
        <Maximize className="h-4 w-4" />
      </button>

      <div className="hidden items-center gap-0.5 sm:flex">
        <Divider />
        <button
          type="button"
          className="icon-btn"
          data-active={showGrid}
          aria-pressed={showGrid}
          onClick={toggleGrid}
          title="Show grid"
          aria-label="Show grid"
        >
          <Grid3x3 className="h-4 w-4" />
        </button>
        {editable && (
          <button
            type="button"
            className="icon-btn"
            data-active={snapToGrid}
            aria-pressed={snapToGrid}
            onClick={toggleSnap}
            title="Snap to grid"
            aria-label="Snap to grid"
          >
            <Magnet className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
