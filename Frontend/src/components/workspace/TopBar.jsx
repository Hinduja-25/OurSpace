import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, CloudOff, Eye, LoaderCircle, RefreshCw } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { boardsApi } from "../../api/endpoints.js";
import { errorMessage } from "../../api/client.js";
import { toast } from "../../stores/toastStore.js";
import { LogoMark } from "../ui/Brand.jsx";
import UserMenu from "../UserMenu.jsx";

const SAVE_STATES = {
  saved: { icon: Check, label: "Saved", className: "text-zinc-500" },
  saving: { icon: LoaderCircle, label: "Saving…", className: "text-zinc-500", spin: true },
  retrying: { icon: RefreshCw, label: "Couldn't save, retrying…", className: "text-amber-600", spin: true },
  offline: { icon: CloudOff, label: "Offline, changes will sync when you reconnect", className: "text-amber-600" },
};

function SaveStatus() {
  const saveState = useBoardStore((s) => s.saveState);
  const { icon: Icon, label, className, spin } = SAVE_STATES[saveState] ?? SAVE_STATES.saved;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${className}`} role="status" aria-live="polite">
      <Icon className={`h-3.5 w-3.5 ${spin ? "animate-spin" : ""}`} aria-hidden />
      <span className="hidden max-w-56 truncate sm:inline">{label}</span>
    </span>
  );
}

// Board title; the owner can click it to rename.
function BoardTitle() {
  const board = useBoardStore((s) => s.board);
  const canRename = useBoardStore((s) => can(s.role, "rename"));
  const setBoard = useBoardStore((s) => s.setBoard);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const save = async () => {
    setEditing(false);
    const title = draft.trim();
    if (!title || title === board.title) return;

    const previous = board.title;
    setBoard({ title });
    try {
      await boardsApi.rename(board.id, title);
    } catch (error) {
      setBoard({ title: previous });
      toast.error(errorMessage(error, "Could not rename the board"));
    }
  };

  if (editing) {
    return (
      <input
        autoFocus
        aria-label="Board name"
        maxLength={100}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className="h-8 w-56 rounded-md border border-accent px-2 text-sm font-medium outline-none ring-2 ring-accent/20"
      />
    );
  }

  return canRename ? (
    <button
      type="button"
      className="max-w-[40vw] truncate rounded-md px-2 py-1 text-sm font-medium text-zinc-900 hover:bg-zinc-100"
      title="Rename board"
      onClick={() => {
        setDraft(board.title);
        setEditing(true);
      }}
    >
      {board.title}
    </button>
  ) : (
    <h1 className="max-w-[40vw] truncate px-2 text-sm font-medium text-zinc-900">{board.title}</h1>
  );
}

export default function TopBar() {
  const canEdit = useBoardStore((s) => can(s.role, "editElements"));

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-zinc-200 bg-white px-2">
      <Link to="/dashboard" className="flex items-center gap-1 rounded-md p-1 text-zinc-600 hover:bg-zinc-100" title="Back to dashboard">
        <ChevronLeft className="h-4 w-4" aria-hidden />
        <LogoMark className="h-6 w-6" />
        <span className="sr-only">Back to dashboard</span>
      </Link>

      <BoardTitle />

      {canEdit ? (
        <SaveStatus />
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
          <Eye className="h-3.5 w-3.5" aria-hidden />
          View only
        </span>
      )}

      <div className="ml-auto flex items-center gap-2">
        <UserMenu />
      </div>
    </header>
  );
}
