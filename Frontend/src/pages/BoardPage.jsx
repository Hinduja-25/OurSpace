import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { can } from "@shared/permissions.js";
import { boardsApi } from "../api/endpoints.js";
import { errorMessage, errorStatus } from "../api/client.js";
import { useAuthStore } from "../stores/authStore.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { startSession, endSession, hasUnsavedChanges, flushChanges } from "../canvas/commands.js";
import BoardCanvas from "../components/canvas/BoardCanvas.jsx";
import TopBar from "../components/workspace/TopBar.jsx";
import Toolbar from "../components/workspace/Toolbar.jsx";
import PropertiesPanel from "../components/workspace/PropertiesPanel.jsx";
import BottomControls from "../components/workspace/BottomControls.jsx";
import useWorkspaceShortcuts from "../components/workspace/useWorkspaceShortcuts.js";
import Button from "../components/ui/Button.jsx";
import { FullPageSpinner, Logo } from "../components/ui/Brand.jsx";

function BoardMessage({ title, message }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 items-center border-b border-zinc-200 px-4">
        <Logo to="/dashboard" />
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="text-lg font-semibold text-zinc-900">{title}</h1>
        <p className="max-w-sm text-sm text-zinc-600">{message}</p>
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

  const editable = can(role, "editElements");
  useWorkspaceShortcuts({ enabled: status === "ready", editable });

  // Load the board and start a sync session for it.
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    useBoardStore.getState().reset();
    useUiStore.getState().reset();

    boardsApi
      .get(boardId)
      .then((data) => {
        if (cancelled) return;
        useBoardStore.getState().load(data);
        startSession({ boardId, userId });
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError({ status: errorStatus(err), message: errorMessage(err) });
        setStatus("error");
      });

    return () => {
      cancelled = true;
      endSession();
      useBoardStore.getState().reset();
    };
  }, [boardId, userId]);

  // Warn before leaving with unsaved changes; send them when the tab is hidden
  // or the connection returns.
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
    const onOnline = () => flushChanges();

    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    document.title = board?.title ? `${board.title} · Inkboard` : "Inkboard";
    return () => {
      document.title = "Inkboard";
    };
  }, [board?.title]);

  if (status === "loading") return <FullPageSpinner label="Opening board" />;

  if (status === "error") {
    if (error.status === 403) {
      return (
        <BoardMessage
          title="You don't have access to this board"
          message="Boards are private. Ask the owner to share an invitation link with you."
        />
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
    return <BoardMessage title="Your access was removed" message="Ask the owner for a new invitation if you still need this board." />;
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <TopBar />
      <main className="relative flex-1 overflow-hidden">
        <BoardCanvas />
        <Toolbar />
        <PropertiesPanel />
        <BottomControls />
      </main>
    </div>
  );
}
