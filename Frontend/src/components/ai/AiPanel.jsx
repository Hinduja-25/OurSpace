import { useEffect, useRef, useState } from "react";
import { ArrowUp, LoaderCircle, RotateCcw, Sparkles, Square, X } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useAiStore } from "../../stores/aiStore.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { discardAiPreview, loadAiStatus, runAi, stopAi } from "../../canvas/ai.js";
import { cn } from "../../lib/format.js";
import PreviewActions from "./PreviewActions.jsx";
import { AI_TASKS, taskById } from "./aiTasks.js";

const countsText = ({ added, changed, removed }, kind) => {
  if (kind === "insert") return `${added} new element${added === 1 ? "" : "s"}`;
  return [added && `${added} added`, changed && `${changed} changed`, removed && `${removed} removed`]
    .filter(Boolean)
    .join(" · ");
};

function Message({ message }) {
  const preview = useAiStore((s) => s.preview);

  if (message.role === "user") {
    return (
      <div className="ml-8 self-end whitespace-pre-wrap break-words rounded-lg bg-accent-soft px-3 py-2 text-sm text-zinc-900">
        {message.text}
      </div>
    );
  }

  if (message.status === "pending") {
    return (
      <div className="flex items-center gap-2 self-start px-1 text-sm text-zinc-500" role="status">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
        Thinking…
      </div>
    );
  }

  const isActivePreview = preview?.messageId === message.id;

  return (
    <div
      className={cn(
        "mr-4 self-start rounded-lg border px-3 py-2 text-sm",
        message.status === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-zinc-200 bg-white text-zinc-800"
      )}
    >
      <p className="whitespace-pre-wrap break-words">{message.text}</p>
      {message.note && <p className="mt-1 text-xs text-zinc-500">{message.note}</p>}

      {message.counts && (
        <p className="mt-2 text-xs text-zinc-500">
          {countsText(message.counts, message.task === "generate" || message.task === "brainstorm" ? "insert" : "changes")}
          {message.status === "applied" && " · applied"}
          {message.status === "discarded" && " · discarded"}
        </p>
      )}
      {isActivePreview && (
        <>
          <p className="mt-1 text-xs text-zinc-500">Previewed on the board. Nothing is saved until you apply it.</p>
          <PreviewActions className="mt-2" />
        </>
      )}
    </div>
  );
}

function NotConfigured() {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-medium">The AI assistant isn't set up yet</p>
      <p className="mt-1 text-amber-800">
        The server needs a Gemini API key. Add <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY</code> to{" "}
        <code className="rounded bg-amber-100 px-1">Backend/.env</code> and restart the server.
      </p>
    </div>
  );
}

export default function AiPanel() {
  const role = useBoardStore((s) => s.role);
  const selectedCount = useBoardStore((s) => s.selectedIds.length);
  const taskId = useAiStore((s) => s.task);
  const messages = useAiStore((s) => s.messages);
  const pending = useAiStore((s) => s.pending);
  const configured = useAiStore((s) => s.configured);
  const setTask = useAiStore((s) => s.setTask);
  const setOpen = useAiStore((s) => s.setOpen);
  const clearConversation = useAiStore((s) => s.clearConversation);
  const [prompt, setPrompt] = useState("");
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const tasks = AI_TASKS.filter((t) => can(role, t.permission));
  const task = tasks.some((t) => t.id === taskId) ? taskById(taskId) : tasks[0];

  useEffect(() => {
    loadAiStatus();
  }, []);

  // Viewers only have "explain": switch to it if the current mode isn't allowed.
  useEffect(() => {
    if (task && task.id !== taskId) setTask(task.id);
  }, [task, taskId, setTask]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) inputRef.current?.focus();
  }, [taskId]);

  if (!task) return null;

  const canSend = !pending && configured !== false && (prompt.trim().length > 0 || task.optionalPrompt);

  const send = (text = prompt) => {
    if (pending || configured === false) return;
    if (!text.trim() && !task.optionalPrompt) return;
    runAi(text);
    setPrompt("");
  };

  const contextLabel = task.usesBoard
    ? selectedCount > 0
      ? `Using ${selectedCount} selected element${selectedCount === 1 ? "" : "s"}`
      : "Using what's visible on screen"
    : "Adds the result in the middle of your screen";

  const close = () => {
    stopAi();
    setOpen(false);
  };

  return (
    <aside
      aria-label="AI assistant"
      className="panel absolute inset-x-0 bottom-0 z-30 flex max-h-[75dvh] flex-col rounded-b-none md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:max-h-none md:w-80 md:rounded-b-lg"
    >
      <header className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
        <Sparkles className="h-4 w-4 text-accent" aria-hidden />
        <h2 className="text-sm font-medium text-zinc-900">AI assistant</h2>
        <div className="ml-auto flex items-center">
          {messages.length > 0 && (
            <button
              type="button"
              className="icon-btn h-8 w-8"
              onClick={() => {
                stopAi();
                discardAiPreview();
                clearConversation();
              }}
              title="New conversation"
              aria-label="New conversation"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          <button type="button" className="icon-btn h-8 w-8" onClick={close} title="Close" aria-label="Close AI assistant">
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {tasks.length > 1 && (
        <div role="tablist" aria-label="What the AI should do" className="flex gap-1 overflow-x-auto border-b border-zinc-100 px-2 py-1.5">
          {tasks.map((t) => {
            const Icon = t.icon;
            const active = t.id === task.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTask(t.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                  active ? "bg-accent-soft text-accent" : "text-zinc-600 hover:bg-zinc-100"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      <div ref={listRef} className="flex min-h-32 flex-1 flex-col gap-2 overflow-y-auto p-3" aria-live="polite">
        {configured === false && <NotConfigured />}

        {messages.length === 0 && configured !== false && (
          <div>
            <p className="text-sm text-zinc-600">
              {task.usesBoard
                ? "Works with the selected elements, or with what's on screen if nothing is selected."
                : "Results are previewed on the board first, then become normal, editable shapes."}
            </p>
            <p className="mt-3 text-xs font-medium uppercase tracking-wide text-zinc-400">Try</p>
            <ul className="mt-1.5 space-y-1.5">
              {task.suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => send(s)}
                    className="w-full rounded-md border border-zinc-200 px-2.5 py-1.5 text-left text-sm text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((m) => (
          <Message key={m.id} message={m} />
        ))}
      </div>

      <form
        className="border-t border-zinc-100 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <p className="px-1 pb-1.5 text-xs text-zinc-500">{contextLabel}</p>
        <div className="flex items-end gap-2 rounded-md border border-zinc-300 bg-white p-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
          <textarea
            ref={inputRef}
            rows={2}
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={task.placeholder}
            aria-label={task.placeholder}
            disabled={configured === false}
            className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-1 text-sm outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed"
          />
          {pending ? (
            <button type="button" className="icon-btn h-8 w-8 shrink-0" onClick={stopAi} title="Stop" aria-label="Stop">
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent text-white hover:bg-accent-hover disabled:opacity-40"
              title={prompt.trim() ? "Send (Enter)" : task.label}
              aria-label={prompt.trim() ? "Send" : task.label}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
