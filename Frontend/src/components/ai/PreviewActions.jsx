import { Check } from "lucide-react";
import { useAiStore } from "../../stores/aiStore.js";
import { applyAiPreview, discardAiPreview } from "../../canvas/ai.js";
import { toast } from "../../stores/toastStore.js";
import { cn } from "../../lib/format.js";
import Button from "../ui/Button.jsx";

// Apply / Discard for the AI proposal shown on the board.
export default function PreviewActions({ className }) {
  const pending = useAiStore((s) => s.pending);

  const apply = () => {
    if (!applyAiPreview()) toast.error("Couldn't apply the suggestion. You may no longer have edit access.");
  };

  return (
    <div className={cn("flex gap-2", className)}>
      <Button size="sm" variant="accent" onClick={apply} disabled={pending}>
        <Check className="h-4 w-4" aria-hidden />
        Apply
      </Button>
      <Button size="sm" variant="secondary" onClick={discardAiPreview}>
        Discard
      </Button>
    </div>
  );
}
