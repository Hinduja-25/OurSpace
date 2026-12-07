import { Sparkles } from "lucide-react";
import { useAiStore } from "../../stores/aiStore.js";
import PreviewActions from "./PreviewActions.jsx";

// Floating Apply/Discard bar while an AI proposal is previewed on the board.
// Mainly for phones, where the assistant drawer closes to show the preview.
export default function AiPreviewBar() {
  const summary = useAiStore((s) => (s.preview ? s.messages.find((m) => m.id === s.preview.messageId)?.text : null));
  const panelOpen = useAiStore((s) => s.open);

  if (summary == null) return null;

  return (
    <div
      className={`panel absolute left-1/2 top-16 z-30 flex w-[min(28rem,calc(100%-1.5rem))] -translate-x-1/2 items-center gap-3 px-3 py-2 md:top-3 ${
        panelOpen ? "md:hidden" : ""
      }`}
      role="region"
      aria-label="AI suggestion preview"
    >
      <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 truncate text-sm text-zinc-700" title={summary}>
        {summary || "AI suggestion"}
      </p>
      <PreviewActions className="shrink-0" />
    </div>
  );
}
