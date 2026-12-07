import { memo, useMemo } from "react";
import { TEMPLATES } from "@shared/diagram/templates.js";
import { buildDiagram } from "@shared/diagram/builder.js";
import { useUiStore } from "../../stores/uiStore.js";
import { toast } from "../../stores/toastStore.js";
import { elementsToSvg } from "../../canvas/svgExport.js";
import { insertElements } from "../../canvas/insert.js";
import { createId } from "../../lib/id.js";
import Modal from "../ui/Modal.jsx";

// Previews are drawn with the SVG exporter, so they look like the real thing.
const previewCache = new Map();
const previewFor = (template) => {
  if (!previewCache.has(template.id)) {
    let n = 0;
    const { elements } = buildDiagram(template.spec, { createId: () => `p${(n += 1)}` });
    const result = elementsToSvg(elements, { padding: 24, background: null });
    previewCache.set(template.id, result ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}` : null);
  }
  return previewCache.get(template.id);
};

const TemplateCard = memo(function TemplateCard({ template, onPick }) {
  const preview = useMemo(() => previewFor(template), [template]);

  return (
    <button
      type="button"
      onClick={() => onPick(template)}
      title={template.description}
      className="group block w-full min-w-0 overflow-hidden rounded-lg border border-zinc-200 text-left transition hover:border-accent hover:shadow-md focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
    >
      {/* Fixed-height preview; the diagram is scaled down to fit inside it. */}
      <span className="block h-24 overflow-hidden bg-canvas p-2 sm:h-28">
        {preview && <img src={preview} alt="" className="block h-full w-full object-contain" draggable={false} />}
      </span>
      <span className="block border-t border-zinc-100 px-2.5 py-2">
        <span className="block truncate text-sm font-medium text-zinc-900 group-hover:text-accent">{template.name}</span>
        <span className="hidden truncate text-xs text-zinc-500 sm:block">{template.description}</span>
      </span>
    </button>
  );
});

export default function TemplatesDialog() {
  const open = useUiStore((s) => s.templatesOpen);
  const setOpen = useUiStore((s) => s.setTemplatesOpen);

  const pick = (template) => {
    const { elements } = buildDiagram(template.spec, { createId });
    const inserted = insertElements(elements);
    setOpen(false);
    if (inserted) toast.success(`${template.name} added. Everything in it can be edited.`);
  };

  return (
    <Modal open={open} title="Start from a template" onClose={() => setOpen(false)} width="max-w-4xl">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 md:grid-cols-4">
        {TEMPLATES.map((template) => (
          <TemplateCard key={template.id} template={template} onPick={pick} />
        ))}
      </div>
    </Modal>
  );
}
