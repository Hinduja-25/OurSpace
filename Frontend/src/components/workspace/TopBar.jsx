import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, CloudOff, Eye, LoaderCircle, RefreshCw, Share2, Sparkles, Users } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useAiStore } from "../../stores/aiStore.js";
import { useAuthStore } from "../../stores/authStore.js";
import { usePresenceStore, uniqueCollaborators } from "../../stores/presenceStore.js";
import { boardsApi } from "../../api/endpoints.js";
import { errorMessage } from "../../api/client.js";
import { toast } from "../../stores/toastStore.js";
import { LogoMark, Avatar } from "../ui/Brand.jsx";
import Button from "../ui/Button.jsx";
import UserMenu from "../UserMenu.jsx";
import NotificationBell from "../notifications/NotificationBell.jsx";
import FileMenu from "./FileMenu.jsx";

// Loaded the first time the dialog opens.
const ShareDialog = lazy(() => import("./ShareDialog.jsx"));

const SAVE_STATES = {
  saved: { icon: Check, label: "Saved", className: "text-zinc-500" },
  saving: { icon: LoaderCircle, label: "Saving…", className: "text-zinc-500", spin: true },
  retrying: { icon: RefreshCw, label: "Couldn't save, retrying…", className: "text-amber-600", spin: true },
  offline: { icon: CloudOff, label: "Offline, changes will sync when you reconnect", className: "text-amber-600" },
  connecting: { icon: LoaderCircle, label: "Connecting…", className: "text-zinc-500", spin: true },
  reconnecting: { icon: CloudOff, label: "Connection lost, reconnecting…", className: "text-amber-600" },
};

// Save state for editors; connection state for everyone.
function SaveStatus({ canEdit }) {
  const saveState = useBoardStore((s) => s.saveState);
  const connection = usePresenceStore((s) => s.connection);

  // While disconnected, changes queue locally and are sent after reconnecting.
  if (connection === "connected" && !canEdit) return null;
  const key = connection === "connected" ? saveState : connection;

  const { icon: Icon, label, className, spin } = SAVE_STATES[key] ?? SAVE_STATES.saved;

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

const MAX_AVATARS = 4;

// Everyone else currently on the board.
function Collaborators({ onClick }) {
  const selfId = useAuthStore((s) => s.user?.id);
  const collaborators = usePresenceStore((s) => s.collaborators);
  const others = uniqueCollaborators(collaborators, selfId);

  if (others.length === 0) return null;

  const shown = others.slice(0, MAX_AVATARS);
  const extra = others.length - shown.length;
  const names = others.map((c) => c.name).join(", ");

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center rounded-full p-0.5 hover:bg-zinc-100"
      title={`Also here: ${names}`}
      aria-label={`${others.length} other ${others.length === 1 ? "person" : "people"} on this board: ${names}`}
    >
      <span className="flex -space-x-2">
        {shown.map((c) => (
          <Avatar key={c.userId} user={{ id: c.userId, name: c.name }} size="h-7 w-7" className="ring-2 ring-white" />
        ))}
        {extra > 0 && (
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 text-xs font-medium text-zinc-700 ring-2 ring-white">
            +{extra}
          </span>
        )}
      </span>
    </button>
  );
}

export default function TopBar() {
  const canEdit = useBoardStore((s) => can(s.role, "editElements"));
  const isOwner = useBoardStore((s) => can(s.role, "invite"));
  const [shareOpen, setShareOpen] = useState(false);
  const aiOpen = useAiStore((s) => s.open);
  const toggleAi = useAiStore((s) => s.toggle);

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-zinc-200 bg-white px-2">
      <Link to="/dashboard" className="flex items-center gap-1 rounded-md p-1 text-zinc-600 hover:bg-zinc-100" title="Back to dashboard">
        <ChevronLeft className="h-4 w-4" aria-hidden />
        <LogoMark className="h-6 w-6" />
        <span className="sr-only">Back to dashboard</span>
      </Link>

      <BoardTitle />

      {!canEdit && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600" title="View only">
          <Eye className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">View only</span>
          <span className="sr-only sm:hidden">View only</span>
        </span>
      )}
      <SaveStatus canEdit={canEdit} />

      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <Collaborators onClick={() => setShareOpen(true)} />
        <button
          type="button"
          className="icon-btn h-8 w-auto gap-1.5 px-2 text-sm font-medium"
          data-active={aiOpen}
          aria-pressed={aiOpen}
          onClick={toggleAi}
          title="AI assistant"
        >
          <Sparkles className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">AI</span>
          <span className="sr-only sm:hidden">AI assistant</span>
        </button>
        <FileMenu />
        {isOwner ? (
          <Button size="sm" variant="accent" onClick={() => setShareOpen(true)}>
            <Share2 className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">Share</span>
          </Button>
        ) : (
          <button type="button" className="icon-btn h-8 w-8" onClick={() => setShareOpen(true)} title="People on this board">
            <Users className="h-4 w-4" aria-hidden />
            <span className="sr-only">People on this board</span>
          </button>
        )}
        <NotificationBell />
        <UserMenu />
      </div>

      {shareOpen && (
        <Suspense fallback={null}>
          <ShareDialog open onClose={() => setShareOpen(false)} />
        </Suspense>
      )}
    </header>
  );
}
