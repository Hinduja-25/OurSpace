import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { can } from "@shared/permissions.js";
import { NOTIFICATION_TYPES } from "@shared/notifications.js";
import { boardsApi } from "../api/endpoints.js";
import { errorMessage, errorStatus } from "../api/client.js";
import { useAuthStore } from "../stores/authStore.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { useNotificationStore } from "../stores/notificationStore.js";
import { hasUnsavedChanges, flushChanges } from "../canvas/commands.js";
import { openBoard } from "../realtime/boardSession.js";
import BoardCanvas from "../components/canvas/BoardCanvas.jsx";
import TopBar from "../components/workspace/TopBar.jsx";
import Toolbar from "../components/workspace/Toolbar.jsx";
import PropertiesPanel from "../components/workspace/PropertiesPanel.jsx";
import BottomControls from "../components/workspace/BottomControls.jsx";
import useWorkspaceShortcuts from "../components/workspace/useWorkspaceShortcuts.js";
import EmptyBoardHint from "../components/workspace/EmptyBoardHint.jsx";
import CanvasContextMenu from "../components/workspace/CanvasContextMenu.jsx";
import AiPreviewBar from "../components/ai/AiPreviewBar.jsx";
import RequestAccess from "../components/workspace/RequestAccess.jsx";
import NotificationBell from "../components/notifications/NotificationBell.jsx";
import Button from "../components/ui/Button.jsx";
import { FullPageSpinner, Logo } from "../components/ui/Brand.jsx";
import { useAiStore } from "../stores/aiStore.js";
import { resetAi } from "../canvas/ai.js";

// Loaded the first time someone opens them.
const AiPanel = lazy(() => import("../components/ai/AiPanel.jsx"));
const TemplatesDialog = lazy(() => import("../components/workspace/TemplatesDialog.jsx"));

function BoardMessage({ title, message, children }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-200 px-4">
        <Logo to="/dashboard" />
        <NotificationBell />
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
        <h1 className="text-lg font-semibold text-zinc-900">{title}</h1>
        <p className="max-w-sm text-sm text-zinc-600">{message}</p>
        {children}
        <Link to="/dashboard">
          <Button variant="secondary">Back to dashboard</Button>
        </Link>
      </div>
    </div>
  );
}

export default function BoardPage() {
  const { boardId } = useParams();
  const userId = useAuthStore((s) => s.user?.id);
  const board = useBoardStore((s) => s.board);
  const role = useBoardStore((s) => s.role);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);
  // Bumped to load the board again, e.g. once access was granted.
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  const aiOpen = useAiStore((s) => s.open);
  const templatesOpen = useUiStore((s) => s.templatesOpen);

  const editable = can(role, "editElements");
  useWorkspaceShortcuts({ enabled: status === "ready", editable });

  // Load the board, then connect for live collaboration. The live connection
  // re-reads the board when it joins, so nothing changed in between is missed.
  useEffect(() => {
    let cancelled = false;
    let closeBoard = null;
    setStatus("loading");
    useBoardStore.getState().reset();
    useUiStore.getState().reset();
    resetAi();

    boardsApi
      .get(boardId)
      .then((data) => {
        if (cancelled) return;
        useBoardStore.getState().load(data);
        closeBoard = openBoard({ boardId, userId });
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError({ status: errorStatus(err), message: errorMessage(err) });
        setStatus("error");
      });

    return () => {
      cancelled = true;
      closeBoard?.();
      resetAi();
      useBoardStore.getState().reset();
    };
  }, [boardId, userId, reloadKey]);

  // While this page shows "no access", open the board as soon as the owner
  // approves the request (or the user accepts an invitation to it).
  const lastEvent = useNotificationStore((s) => s.lastEvent);
  const blocked = status === "error" ? error?.status === 403 : status === "ready" && !role && !board?.deleted;
  useEffect(() => {
    const n = lastEvent?.notification;
    if (!blocked || !n || n.boardId !== boardId) return;
    const approved = lastEvent.kind === "new" && n.type === NOTIFICATION_TYPES.ACCESS_APPROVED;
    const accepted = lastEvent.kind === "answered" && lastEvent.answer === "accept";
    if (approved || accepted) reload();
  }, [lastEvent, blocked, boardId, reload]);

  // Warn before leaving with unsaved changes; send them when the tab is hidden.
  useEffect(() => {
    const beforeUnload = (e) => {
      if (hasUnsavedChanges()) {
        flushChanges();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flushChanges();
    };

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);

  useEffect(() => {
    document.title = board?.title ? `${board.title} · ourSpace` : "ourSpace";
    return () => {
      document.title = "ourSpace";
    };
  }, [board?.title]);

  if (status === "loading") return <FullPageSpinner label="Opening board" />;

  if (status === "error") {
    if (error.status === 403) {
      return (
        <BoardMessage
          title="You don't have access to this board"
          message="Boards are private. Ask the owner for access, or for an invitation link."
        >
          <RequestAccess boardId={boardId} onAccess={reload} />
        </BoardMessage>
      );
    }
    if (error.status === 404 || error.status === 400) {
      return <BoardMessage title="Board not found" message="It may have been deleted, or the link is wrong." />;
    }
    return <BoardMessage title="Couldn't open the board" message={error.message} />;
  }

  if (board?.deleted) {
    return <BoardMessage title="This board was deleted" message="The owner deleted this board." />;
  }

  if (!role) {
    return (
      <BoardMessage title="Your access was removed" message="If you still need this board, ask the owner for access again.">
        <RequestAccess boardId={boardId} onAccess={reload} />
      </BoardMessage>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <TopBar />
      <main className="relative flex-1 overflow-hidden">
        <BoardCanvas />
        <EmptyBoardHint />
        <Toolbar />
        <PropertiesPanel />
        <BottomControls />
        <AiPreviewBar />
        <CanvasContextMenu />
        {aiOpen && (
          <Suspense fallback={null}>
            <AiPanel />
          </Suspense>
        )}
      </main>
      {editable && templatesOpen && (
        <Suspense fallback={null}>
          <TemplatesDialog />
        </Suspense>
      )}
    </div>
  );
}
