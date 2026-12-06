import { useEffect, useRef, useState } from "react";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import { updateElements, deleteElements } from "../../canvas/commands.js";
import { FONT_FAMILY, LINE_HEIGHT, textPadding, measureTextHeight } from "../../canvas/textMeasure.js";

// A textarea placed exactly over the element being edited.
// Escape, Ctrl/Cmd+Enter or clicking elsewhere saves the text.
export default function TextEditor() {
  const editingId = useUiStore((s) => s.editingId);
  const viewport = useUiStore((s) => s.viewport);
  const element = useBoardStore((s) => (editingId ? s.elements[editingId] : null));
  const [value, setValue] = useState("");
  const ref = useRef(null);
  const committed = useRef(false);

  useEffect(() => {
    if (!editingId) return;
    const current = useBoardStore.getState().elements[editingId];
    setValue(current?.text ?? "");
    committed.current = false;

    requestAnimationFrame(() => {
      const textarea = ref.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    });
  }, [editingId]);

  // The element was deleted (e.g. by a collaborator) while editing.
  useEffect(() => {
    if (editingId && !element) useUiStore.getState().setEditingId(null);
  }, [editingId, element]);

  if (!element) return null;

  const commit = () => {
    if (committed.current) return;
    committed.current = true;
    useUiStore.getState().setEditingId(null);

    const text = value.replace(/\s+$/, "");

    if (element.type === "text" && !text.trim()) {
      deleteElements([element.id]);
      return;
    }

    if (text === (element.text ?? "")) return;

    const patch = { text };
    if (element.type === "text") {
      patch.height = measureTextHeight({ ...element, text });
    }
    updateElements([{ id: element.id, patch }]);
  };

  const { scale } = viewport;
  const padding = textPadding(element.type) * scale;
  const fontSize = (element.fontSize ?? 18) * scale;
  const lineCount = Math.max(1, value.split("\n").length);
  const centered = !["text", "sticky"].includes(element.type);
  const contentHeight = lineCount * fontSize * LINE_HEIGHT;
  const boxHeight = element.height * scale;

  const style = {
    position: "absolute",
    left: element.x * scale + viewport.x,
    top: element.y * scale + viewport.y,
    width: element.width * scale,
    height: element.type === "text" ? Math.max(boxHeight, contentHeight + 4) : boxHeight,
    transform: `rotate(${element.rotation ?? 0}deg)`,
    transformOrigin: "top left",
    padding: `${centered ? Math.max(padding, (boxHeight - contentHeight) / 2) : padding}px ${padding}px`,
    fontFamily: FONT_FAMILY,
    fontSize,
    lineHeight: LINE_HEIGHT,
    fontWeight: element.fontWeight === "bold" ? 700 : 400,
    color: element.fontColor ?? "#1f2937",
    textAlign: element.align ?? (centered ? "center" : "left"),
    background: "transparent",
    border: "none",
    outline: "1.5px dashed #3b6cf6",
    outlineOffset: 2,
    resize: "none",
    overflow: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    zIndex: 10,
  };

  return (
    <textarea
      ref={ref}
      aria-label="Edit text"
      value={value}
      maxLength={5000}
      spellCheck
      style={style}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
}
