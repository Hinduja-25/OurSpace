import { LayoutTemplate } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import Button from "../ui/Button.jsx";

// Shown on an empty board: what to do first.
export default function EmptyBoardHint() {
  const isEmpty = useBoardStore((s) => s.order.length === 0);
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const setTemplatesOpen = useUiStore((s) => s.setTemplatesOpen);

  if (!isEmpty) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
      <div className="max-w-xs text-center">
        <p className="text-sm font-medium text-zinc-700">{editable ? "This board is empty" : "Nothing here yet"}</p>
        <p className="mt-1 text-sm text-zinc-500">
          {editable
            ? "Pick a tool on the left and start drawing, or start from a ready-made diagram."
            : "Collaborators' work will appear here as soon as they add it."}
        </p>
        {editable && (
          <Button variant="secondary" size="sm" className="pointer-events-auto mt-4" onClick={() => setTemplatesOpen(true)}>
            <LayoutTemplate className="h-4 w-4" aria-hidden />
            Browse templates
          </Button>
        )}
      </div>
    </div>
  );
}
