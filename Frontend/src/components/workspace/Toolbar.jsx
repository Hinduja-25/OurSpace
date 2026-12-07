import { useState } from "react";
import { LayoutTemplate, Trash2 } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { clearBoard } from "../../canvas/commands.js";
import { ConfirmDialog } from "../ui/Modal.jsx";
import { TOOLS } from "./tools.jsx";

// Vertical tool rail on the left on larger screens; a scrollable dock at the
// bottom on phones.
export default function Toolbar() {
  const tool = useUiStore((s) => s.tool);
  const setTool = useUiStore((s) => s.setTool);
  const setTemplatesOpen = useUiStore((s) => s.setTemplatesOpen);
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const isEmpty = useBoardStore((s) => s.order.length === 0);
  const [confirmClear, setConfirmClear] = useState(false);

  const tools = editable ? TOOLS : TOOLS.filter((t) => t.viewer);

  return (
    <>
      <div
        role="toolbar"
        aria-label="Drawing tools"
        aria-orientation="vertical"
        className="panel absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 gap-0.5 overflow-x-auto p-1
          md:bottom-auto md:left-3 md:top-1/2 md:max-w-none md:-translate-y-1/2 md:translate-x-0 md:flex-col md:overflow-visible"
      >
        {tools.map(({ id, label, key, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="icon-btn shrink-0"
            data-active={tool === id}
            aria-pressed={tool === id}
            title={`${label} (${key})`}
            aria-label={label}
            onClick={() => setTool(id)}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        ))}

        {editable && (
          <>
            <div className="mx-1 w-px shrink-0 bg-zinc-200 md:mx-0 md:my-1 md:h-px md:w-auto" />
            <button
              type="button"
              className="icon-btn shrink-0"
              title="Templates"
              aria-label="Templates"
              onClick={() => setTemplatesOpen(true)}
            >
              <LayoutTemplate className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="icon-btn shrink-0 hover:text-red-600"
              title="Clear board"
              aria-label="Clear board"
              disabled={isEmpty}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Clear the whole board?"
        message="Every element on this board will be deleted for everyone. You can undo this right after."
        confirmLabel="Clear board"
        danger
        onClose={() => setConfirmClear(false)}
        onConfirm={() => {
          clearBoard();
          setConfirmClear(false);
        }}
      />
    </>
  );
}
