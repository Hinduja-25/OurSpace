import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  BringToFront,
  SendToBack,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Group,
  Ungroup,
  Lock,
  LockOpen,
  ChevronDown,
} from "lucide-react";
import { can } from "@shared/permissions.js";
import { useAiStore } from "../../stores/aiStore.js";
import { STICKY_COLORS, isConnectorType } from "@shared/elements.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { useUiStore } from "../../stores/uiStore.js";
import {
  appliesTo,
  styleSelected,
  updateElements,
  duplicateSelected,
  deleteSelected,
  groupSelected,
  ungroupSelected,
  layerSelected,
  setLockedSelected,
} from "../../canvas/commands.js";
import { measureTextHeight } from "../../canvas/textMeasure.js";
import { cn } from "../../lib/format.js";
import { toolElementType } from "./tools.jsx";

const STROKES = ["#1f2937", "#e03131", "#2f9e44", "#1971c2", "#f08c00", "#9c36b5", "#868e96"];
const FILLS = ["transparent", "#ffffff", "#ffc9c9", "#b2f2bb", "#a5d8ff", "#ffec99", "#eebefa", "#e9ecef"];
const FONT_SIZES = [12, 14, 16, 18, 24, 32, 48, 64];
const WIDTHS = [1, 2, 4, 8];

const DEFAULTS = { opacity: 1, strokeWidth: 2, dash: "solid", fontWeight: "normal", align: "center", fill: "transparent" };

// The shared value of an attribute across elements, or undefined if mixed.
const common = (elements, attribute) => {
  const values = elements.map((el) => el[attribute] ?? DEFAULTS[attribute]);
  return values.every((v) => v === values[0]) ? values[0] : undefined;
};

function Section({ title, children }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">{title}</p>
      {children}
    </div>
  );
}

function Swatches({ colors, value, onChange, label }) {
  const custom = value && value !== "transparent" && !colors.includes(value) ? value : null;

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          title={color === "transparent" ? "No fill" : color}
          aria-label={color === "transparent" ? "No fill" : color}
          onClick={() => onChange(color)}
          className={cn(
            "h-6 w-6 rounded-md border",
            value === color ? "border-accent ring-2 ring-accent/30" : "border-zinc-300"
          )}
          style={
            color === "transparent"
              ? { background: "linear-gradient(135deg, #fff 45%, #e03131 45%, #e03131 55%, #fff 55%)" }
              : { backgroundColor: color }
          }
        />
      ))}
      <label
        className={cn(
          "relative h-6 w-6 cursor-pointer overflow-hidden rounded-md border",
          custom ? "border-accent ring-2 ring-accent/30" : "border-zinc-300"
        )}
        title="Custom colour"
        style={{ background: custom ?? "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}
      >
        <input
          type="color"
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label={`Custom ${label.toLowerCase()}`}
          value={/^#[0-9a-f]{6}$/i.test(value ?? "") ? value : "#000000"}
          onChange={(e) => onChange(e.target.value, "color-picker")}
        />
      </label>
    </div>
  );
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.label}
          aria-label={option.label}
          onClick={() => onChange(option.value)}
          className={cn(
            "flex h-8 flex-1 items-center justify-center rounded-md border text-xs",
            value === option.value ? "border-accent bg-accent-soft text-accent" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
          )}
        >
          {option.content}
        </button>
      ))}
    </div>
  );
}

// Numeric input that commits on blur or Enter.
function NumberField({ label, value, onCommit, min }) {
  const [draft, setDraft] = useState(String(value ?? ""));

  useEffect(() => setDraft(String(value ?? "")), [value]);

  const commit = () => {
    const number = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(number) || (min !== undefined && number < min)) {
      setDraft(String(value ?? ""));
      return;
    }
    if (number !== value) onCommit(number);
  };

  return (
    <label className="flex items-center gap-1 rounded-md border border-zinc-200 px-2 focus-within:border-accent">
      <span className="text-[11px] text-zinc-400">{label}</span>
      <input
        type="number"
        className="h-7 w-full min-w-0 bg-transparent text-xs tabular-nums text-zinc-800 outline-none"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}

// Text input that commits on blur or Enter (connector labels).
function LabelField({ element }) {
  const [draft, setDraft] = useState(element.text ?? "");

  useEffect(() => setDraft(element.text ?? ""), [element.id, element.text]);

  const commit = () => {
    const text = draft.trim().slice(0, 200);
    if (text === (element.text ?? "")) return;
    updateElements([{ id: element.id, patch: { text, ...(element.fontSize ? {} : { fontSize: 14 }) } }]);
  };

  return (
    <input
      type="text"
      aria-label="Connector label"
      placeholder="Add a label"
      maxLength={200}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(element.text ?? "");
          e.currentTarget.blur();
        }
        e.stopPropagation(); // keep workspace shortcuts (Delete, letters) out of typing
      }}
      className="h-8 w-full rounded-md border border-zinc-200 px-2 text-xs text-zinc-800 outline-none focus:border-accent"
    />
  );
}

const round = (value) => Math.round((value ?? 0) * 10) / 10;

export default function PropertiesPanel() {
  const selection = useBoardStore(useShallow((s) => s.selectedIds.map((id) => s.elements[id]).filter(Boolean)));
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const tool = useUiStore((s) => s.tool);
  const style = useUiStore((s) => s.style);
  const setStyle = useUiStore((s) => s.setStyle);
  // Starts folded on phones, where it would otherwise cover much of the canvas.
  const [collapsed, setCollapsed] = useState(() => window.matchMedia?.("(max-width: 767px)").matches ?? false);
  const aiOpen = useAiStore((s) => s.open);

  const drawingType = toolElementType(tool);
  const hasSelection = selection.length > 0;

  if (!editable || (!hasSelection && !drawingType)) return null;

  const types = hasSelection ? [...new Set(selection.map((el) => el.type))] : [drawingType];
  const shows = (attribute) => types.some((type) => appliesTo(attribute, type));
  const onlyStickies = types.every((t) => t === "sticky");

  const value = (attribute) => {
    if (hasSelection) return common(selection, attribute);
    if (attribute === "fill" && drawingType === "sticky") return style.stickyFill;
    return style[attribute];
  };

  const apply = (patch, mergeKey) => {
    if (hasSelection) {
      styleSelected(patch, { mergeKey });
    } else if (drawingType === "sticky" && patch.fill) {
      setStyle({ stickyFill: patch.fill });
    } else {
      setStyle(patch);
    }
  };

  const single = selection.length === 1 ? selection[0] : null;
  const showGeometry = single && !(isConnectorType(single.type) && (single.sourceId || single.targetId));
  const hasBox = single && single.width !== undefined;
  const allLocked = hasSelection && selection.every((el) => el.locked);
  const anyGrouped = selection.some((el) => el.groupId);

  const updateGeometry = (patch) => {
    if (single.type === "circle" && (patch.width || patch.height)) {
      const size = patch.width ?? patch.height;
      patch = { width: size, height: size };
    }
    if (single.type === "text" && patch.width) {
      patch.height = measureTextHeight({ ...single, width: patch.width });
    }
    updateElements([{ id: single.id, patch }]);
  };

  return (
    <aside
      aria-label="Properties"
      className={cn(
        "panel absolute inset-x-3 bottom-16 z-20 max-h-[45vh] overflow-y-auto md:inset-x-auto md:bottom-auto md:top-3 md:max-h-[calc(100%-1.5rem)] md:w-60",
        // Sits to the left of the AI panel when that is open.
        aiOpen ? "md:right-[21.5rem]" : "md:right-3"
      )}
    >
      <button
        type="button"
        className="flex w-full items-center justify-between border-b border-zinc-100 px-3 py-2 text-xs font-medium text-zinc-700"
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
      >
        {hasSelection ? `${selection.length} selected` : "Style for new shapes"}
        <ChevronDown className={cn("h-4 w-4 transition-transform", collapsed && "-rotate-90")} />
      </button>

      {!collapsed && (
        <div className="space-y-4 p-3">
          {shows("stroke") && (
            <Section title="Stroke">
              <Swatches colors={STROKES} value={value("stroke")} label="Stroke colour" onChange={(c, key) => apply({ stroke: c }, key)} />
            </Section>
          )}

          {shows("fill") && (
            <Section title={onlyStickies ? "Note colour" : "Fill"}>
              <Swatches
                colors={onlyStickies ? STICKY_COLORS : FILLS}
                value={value("fill")}
                label="Fill colour"
                onChange={(c, key) => apply({ fill: c }, key)}
              />
            </Section>
          )}

          {shows("strokeWidth") && (
            <Section title="Stroke width">
              <Segmented
                label="Stroke width"
                value={value("strokeWidth")}
                onChange={(w) => apply({ strokeWidth: w })}
                options={WIDTHS.map((w) => ({
                  value: w,
                  label: `${w}px`,
                  content: <span className="block w-6 rounded-full bg-current" style={{ height: Math.max(1, w * 0.75) }} />,
                }))}
              />
            </Section>
          )}

          {shows("dash") && (
            <Section title="Border style">
              <Segmented
                label="Border style"
                value={value("dash")}
                onChange={(dash) => apply({ dash })}
                options={[
                  { value: "solid", label: "Solid", content: <span className="block w-6 border-t-2 border-current" /> },
                  { value: "dashed", label: "Dashed", content: <span className="block w-6 border-t-2 border-dashed border-current" /> },
                  { value: "dotted", label: "Dotted", content: <span className="block w-6 border-t-2 border-dotted border-current" /> },
                ]}
              />
            </Section>
          )}

          {single && isConnectorType(single.type) && (
            <Section title="Label">
              <LabelField element={single} />
            </Section>
          )}

          {shows("arrowEnd") && hasSelection && (
            <Section title="Arrowheads">
              <div className="flex gap-1">
                {[
                  ["arrowStart", "Start"],
                  ["arrowEnd", "End"],
                ].map(([attribute, label]) => {
                  const on = selection.every((el) => (attribute === "arrowEnd" ? el.arrowEnd ?? el.type === "arrow" : el.arrowStart));
                  return (
                    <button
                      key={attribute}
                      type="button"
                      aria-pressed={on}
                      onClick={() => apply({ [attribute]: !on })}
                      className={cn(
                        "h-8 flex-1 rounded-md border text-xs",
                        on ? "border-accent bg-accent-soft text-accent" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </Section>
          )}

          {shows("fontSize") && (
            <Section title="Text">
              <div className="flex gap-1">
                <select
                  aria-label="Font size"
                  className="h-8 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs"
                  value={value("fontSize") ?? ""}
                  onChange={(e) => apply({ fontSize: Number(e.target.value) })}
                >
                  {value("fontSize") === undefined && <option value="">Mixed</option>}
                  {FONT_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}px
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-btn h-8 w-8 border border-zinc-200"
                  data-active={value("fontWeight") === "bold"}
                  aria-pressed={value("fontWeight") === "bold"}
                  title="Bold"
                  aria-label="Bold"
                  onClick={() => apply({ fontWeight: value("fontWeight") === "bold" ? "normal" : "bold" })}
                >
                  <Bold className="h-4 w-4" />
                </button>
              </div>
              <Segmented
                label="Text alignment"
                value={value("align")}
                onChange={(align) => apply({ align })}
                options={[
                  { value: "left", label: "Align left", content: <AlignLeft className="h-4 w-4" /> },
                  { value: "center", label: "Align centre", content: <AlignCenter className="h-4 w-4" /> },
                  { value: "right", label: "Align right", content: <AlignRight className="h-4 w-4" /> },
                ]}
              />
              <Swatches colors={STROKES} value={value("fontColor")} label="Font colour" onChange={(c, key) => apply({ fontColor: c }, key)} />
            </Section>
          )}

          <Section title="Opacity">
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              aria-label="Opacity"
              className="w-full accent-[#3b6cf6]"
              value={Math.round((value("opacity") ?? 1) * 100)}
              onChange={(e) => apply({ opacity: Number(e.target.value) / 100 }, "opacity")}
            />
          </Section>

          {showGeometry && (
            <Section title="Position and size">
              <div className="grid grid-cols-2 gap-1">
                <NumberField label="X" value={round(single.x)} onCommit={(x) => updateGeometry({ x })} />
                <NumberField label="Y" value={round(single.y)} onCommit={(y) => updateGeometry({ y })} />
                {hasBox && (
                  <>
                    <NumberField label="W" min={5} value={round(single.width)} onCommit={(width) => updateGeometry({ width })} />
                    <NumberField label="H" min={5} value={round(single.height)} onCommit={(height) => updateGeometry({ height })} />
                  </>
                )}
                <NumberField
                  label="°"
                  value={round(single.rotation)}
                  onCommit={(r) => updateGeometry({ rotation: Math.max(-360, Math.min(360, r)) })}
                />
              </div>
            </Section>
          )}

          {hasSelection && (
            <>
              <Section title="Layer">
                <div className="grid grid-cols-4 gap-1">
                  <button type="button" className="icon-btn w-full border border-zinc-200" title="Send to back (Ctrl+Shift+[)" aria-label="Send to back" onClick={() => layerSelected("back")}>
                    <SendToBack className="h-4 w-4" />
                  </button>
                  <button type="button" className="icon-btn w-full border border-zinc-200" title="Send backward (Ctrl+[)" aria-label="Send backward" onClick={() => layerSelected("backward")}>
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button type="button" className="icon-btn w-full border border-zinc-200" title="Bring forward (Ctrl+])" aria-label="Bring forward" onClick={() => layerSelected("forward")}>
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button type="button" className="icon-btn w-full border border-zinc-200" title="Bring to front (Ctrl+Shift+])" aria-label="Bring to front" onClick={() => layerSelected("front")}>
                    <BringToFront className="h-4 w-4" />
                  </button>
                </div>
              </Section>

              <Section title="Actions">
                <div className="grid grid-cols-4 gap-1">
                  <button type="button" className="icon-btn w-full border border-zinc-200" title="Duplicate (Ctrl+D)" aria-label="Duplicate" onClick={duplicateSelected}>
                    <Copy className="h-4 w-4" />
                  </button>
                  {anyGrouped ? (
                    <button type="button" className="icon-btn w-full border border-zinc-200" title="Ungroup (Ctrl+Shift+G)" aria-label="Ungroup" onClick={ungroupSelected}>
                      <Ungroup className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="icon-btn w-full border border-zinc-200"
                      title="Group (Ctrl+G)"
                      aria-label="Group"
                      disabled={selection.length < 2}
                      onClick={groupSelected}
                    >
                      <Group className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn w-full border border-zinc-200"
                    title={allLocked ? "Unlock" : "Lock"}
                    aria-label={allLocked ? "Unlock" : "Lock"}
                    onClick={() => setLockedSelected(!allLocked)}
                  >
                    {allLocked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn w-full border border-zinc-200 hover:text-red-600"
                    title="Delete (Del)"
                    aria-label="Delete"
                    onClick={deleteSelected}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Section>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
