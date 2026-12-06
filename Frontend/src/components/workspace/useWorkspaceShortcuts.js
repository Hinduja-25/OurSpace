import { useEffect } from "react";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import {
  undo,
  redo,
  deleteSelected,
  duplicateSelected,
  selectAll,
  groupSelected,
  ungroupSelected,
  layerSelected,
  nudgeSelected,
} from "../../canvas/commands.js";
import { zoomIn, zoomOut, resetZoom, fitToContent } from "../../canvas/viewActions.js";
import { TOOL_BY_KEY } from "./tools.jsx";

const isTyping = (target) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// Keyboard shortcuts for the whiteboard. Ignored while typing.
export default function useWorkspaceShortcuts({ enabled, editable }) {
  useEffect(() => {
    if (!enabled) return undefined;
    const ui = useUiStore.getState;

    const onKeyDown = (e) => {
      if (isTyping(e.target) || ui().editingId) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.code === "Space") {
        if (!e.repeat) ui().setSpacePanning(true);
        e.preventDefault();
        return;
      }

      if (mod) {
        let handled = true;
        if (key === "z" && !e.shiftKey) undo();
        else if ((key === "z" && e.shiftKey) || key === "y") redo();
        else if (key === "d") duplicateSelected();
        else if (key === "a") selectAll();
        else if (key === "g") (e.shiftKey ? ungroupSelected : groupSelected)();
        else if (e.code === "BracketRight") layerSelected(e.shiftKey ? "front" : "forward");
        else if (e.code === "BracketLeft") layerSelected(e.shiftKey ? "back" : "backward");
        else if (key === "=" || key === "+") zoomIn();
        else if (key === "-") zoomOut();
        else if (key === "0") resetZoom();
        else handled = false;

        if (handled) e.preventDefault();
        return;
      }

      if (e.shiftKey && e.code === "Digit1") {
        fitToContent();
        return;
      }

      if (key === "delete" || key === "backspace") {
        deleteSelected();
        e.preventDefault();
      } else if (key === "escape") {
        useBoardStore.getState().clearSelection();
        ui().setTool("select");
      } else if (ARROWS[e.key]) {
        if (useBoardStore.getState().selectedIds.length === 0) return;
        const [dx, dy] = ARROWS[e.key];
        const step = e.shiftKey ? 10 : 1;
        nudgeSelected(dx * step, dy * step);
        e.preventDefault();
      } else if (!e.altKey && TOOL_BY_KEY[key]) {
        const tool = TOOL_BY_KEY[key];
        if (editable || tool.viewer) ui().setTool(tool.id);
      }
    };

    const onKeyUp = (e) => {
      if (e.code === "Space") ui().setSpacePanning(false);
    };
    const onBlur = () => ui().setSpacePanning(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [enabled, editable]);
}
