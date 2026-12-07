import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogIn, LogOut, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { boardsApi } from "../api/endpoints.js";
import { errorMessage } from "../api/client.js";
import { useAuthStore } from "../stores/authStore.js";
import { toast } from "../stores/toastStore.js";
import { relativeTime, cn } from "../lib/format.js";
import { Logo, Spinner } from "../components/ui/Brand.jsx";
import Button from "../components/ui/Button.jsx";
import Menu, { MenuItem } from "../components/ui/Menu.jsx";
import { ConfirmDialog } from "../components/ui/Modal.jsx";
import UserMenu from "../components/UserMenu.jsx";
import NotificationBell from "../components/notifications/NotificationBell.jsx";
import { useNotificationStore } from "../stores/notificationStore.js";
import { CreateBoardDialog, JoinBoardDialog, RenameBoardDialog } from "../components/dashboard/BoardDialogs.jsx";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "recent", label: "Recent" },
  { id: "owned", label: "Owned by me" },
  { id: "shared", label: "Shared with me" },
];

const ROLE_STYLES = {
  owner: "bg-zinc-100 text-zinc-700",
  editor: "bg-blue-50 text-blue-700",
  viewer: "bg-amber-50 text-amber-700",
};

const EMPTY_MESSAGES = {
  all: "No boards yet. Create one to start drawing.",
  recent: "Boards you open will show up here.",
  owned: "You haven't created any boards yet.",
  shared: "Nothing has been shared with you yet. Ask a teammate to invite you.",
};

function BoardThumbnail({ title }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-canvas text-sm font-semibold text-zinc-500">
      {title.trim()[0]?.toUpperCase() ?? "B"}
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [boards, setBoards] = useState([]);
  const [status, setStatus] = useState("loading");
  const [loadError, setLoadError] = useState("");

  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [confirm, setConfirm] = useState(null); // { board, action: "delete" | "leave" }
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Debounce search typing.
  useEffect(() => {
    const id = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);

  // `quiet` refreshes in place, without the loading state.
  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setStatus("loading");
      try {
        const data = await boardsApi.list({ filter, ...(query ? { search: query } : {}) });
        setBoards(data.boards);
        setStatus("ready");
      } catch (error) {
        if (quiet) return;
        setLoadError(errorMessage(error, "Could not load your boards"));
        setStatus("error");
      }
    },
    [filter, query]
  );

  useEffect(() => {
    load();
  }, [load]);

  // A notification changed which boards this user has (joined, removed,
  // board deleted, role changed): refresh the list.
  const boardsVersion = useNotificationStore((s) => s.boardsVersion);
  const seenVersion = useRef(boardsVersion);
  useEffect(() => {
    if (boardsVersion === seenVersion.current) return;
    seenVersion.current = boardsVersion;
    load({ quiet: true });
  }, [boardsVersion, load]);

  useEffect(() => {
    document.title = "Boards · ourSpace";
  }, []);

  const runConfirm = async () => {
    const { board, action } = confirm;
    setConfirmLoading(true);
    try {
      if (action === "delete") {
        await boardsApi.remove(board.id);
        toast.success(`"${board.title}" was deleted`);
      } else {
        await boardsApi.leave(board.id, user.id);
        toast.success(`You left "${board.title}"`);
      }
      setBoards((list) => list.filter((b) => b.id !== board.id));
      setConfirm(null);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setConfirmLoading(false);
    }
  };

  return (
    <div className="min-h-full bg-zinc-50/60">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo to="/dashboard" />
          <div className="flex items-center gap-2">
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-zinc-900">Boards</h1>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setJoining(true)}>
              <LogIn className="h-4 w-4" aria-hidden />
              Join board
            </Button>
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              New board
            </Button>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Filter boards">
            {FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                onClick={() => setFilter(id)}
                className={cn(
                  "whitespace-nowrap rounded-md px-3 py-1.5 text-sm",
                  filter === id ? "bg-white font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-600 hover:text-zinc-900"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="relative block sm:w-64">
            <span className="sr-only">Search boards</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
            <input
              type="search"
              placeholder="Search by name"
              value={search}
              maxLength={100}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-md border border-zinc-300 bg-white pl-9 pr-3 text-sm placeholder:text-zinc-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </label>
        </div>

        <section className="mt-4 overflow-hidden rounded-lg border border-zinc-200 bg-white" aria-live="polite">
          {status === "loading" && <Spinner label="Loading boards" className="py-16" />}

          {status === "error" && (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <p className="text-sm text-zinc-600">{loadError}</p>
              <Button variant="secondary" size="sm" onClick={() => load()}>
                Try again
              </Button>
            </div>
          )}

          {status === "ready" && boards.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
              <p className="text-sm text-zinc-600">{query ? `No boards match "${query}".` : EMPTY_MESSAGES[filter]}</p>
              {!query && (filter === "all" || filter === "owned") && (
                <Button size="sm" onClick={() => setCreating(true)}>
                  <Plus className="h-4 w-4" aria-hidden />
                  New board
                </Button>
              )}
            </div>
          )}

          {status === "ready" && boards.length > 0 && (
            <ul className="divide-y divide-zinc-100">
              {boards.map((board) => (
                <li key={board.id} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50">
                  <Link to={`/b/${board.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <BoardThumbnail title={board.title} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-900">{board.title}</p>
                      <p className="truncate text-xs text-zinc-500">
                        {board.role === "owner" ? "You" : board.owner?.name ?? "Unknown owner"} · Edited{" "}
                        {relativeTime(board.updatedAt)}
                        {filter === "recent" && board.lastVisitedAt && ` · Opened ${relativeTime(board.lastVisitedAt)}`}
                      </p>
                    </div>
                  </Link>

                  <span className={cn("hidden rounded-full px-2 py-0.5 text-xs capitalize sm:inline", ROLE_STYLES[board.role])}>
                    {board.role}
                  </span>

                  <Menu
                    trigger={({ toggle, open }) => (
                      <button
                        type="button"
                        className="icon-btn h-8 w-8"
                        onClick={toggle}
                        aria-haspopup="menu"
                        aria-expanded={open}
                        aria-label={`Actions for ${board.title}`}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    )}
                  >
                    <MenuItem onClick={() => navigate(`/b/${board.id}`)}>Open</MenuItem>
                    {board.role === "owner" ? (
                      <>
                        <MenuItem icon={Pencil} onClick={() => setRenaming(board)}>
                          Rename
                        </MenuItem>
                        <MenuItem icon={Trash2} danger onClick={() => setConfirm({ board, action: "delete" })}>
                          Delete
                        </MenuItem>
                      </>
                    ) : (
                      <MenuItem icon={LogOut} danger onClick={() => setConfirm({ board, action: "leave" })}>
                        Leave board
                      </MenuItem>
                    )}
                  </Menu>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <CreateBoardDialog open={creating} onClose={() => setCreating(false)} />
      <JoinBoardDialog open={joining} onClose={() => setJoining(false)} />
      <RenameBoardDialog
        board={renaming}
        onClose={() => setRenaming(null)}
        onRenamed={(updated) => setBoards((list) => list.map((b) => (b.id === updated.id ? { ...b, title: updated.title } : b)))}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.action === "delete" ? "Delete this board?" : "Leave this board?"}
        message={
          confirm?.action === "delete"
            ? `"${confirm?.board.title}" and everything on it will be permanently deleted for all collaborators.`
            : `You will lose access to "${confirm?.board.title}" until someone invites you again.`
        }
        confirmLabel={confirm?.action === "delete" ? "Delete board" : "Leave board"}
        danger
        loading={confirmLoading}
        onConfirm={runConfirm}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
