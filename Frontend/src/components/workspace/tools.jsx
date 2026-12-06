import {
  MousePointer2,
  Hand,
  Pencil,
  Eraser,
  Square,
  Circle,
  Diamond,
  Minus,
  ArrowRight,
  Type,
  StickyNote,
} from "lucide-react";

// Lucide has no ellipse icon; this matches its stroke style.
function EllipseIcon({ className, strokeWidth = 2, ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      {...props}
    >
      <ellipse cx="12" cy="12" rx="10" ry="6.5" />
    </svg>
  );
}

export const TOOLS = [
  { id: "select", label: "Select", key: "V", icon: MousePointer2, viewer: true },
  { id: "hand", label: "Pan", key: "H", icon: Hand, viewer: true },
  { id: "pen", label: "Pen", key: "P", icon: Pencil },
  { id: "eraser", label: "Eraser", key: "E", icon: Eraser },
  { id: "rectangle", label: "Rectangle", key: "R", icon: Square },
  { id: "circle", label: "Circle", key: "C", icon: Circle },
  { id: "ellipse", label: "Ellipse", key: "O", icon: EllipseIcon },
  { id: "diamond", label: "Diamond", key: "D", icon: Diamond },
  { id: "line", label: "Line", key: "L", icon: Minus },
  { id: "arrow", label: "Arrow", key: "A", icon: ArrowRight },
  { id: "text", label: "Text", key: "T", icon: Type },
  { id: "sticky", label: "Sticky note", key: "S", icon: StickyNote },
];

export const TOOL_BY_KEY = Object.fromEntries(TOOLS.map((tool) => [tool.key.toLowerCase(), tool]));

// The element type a drawing tool creates (null for non-drawing tools).
export const toolElementType = (tool) =>
  ["select", "hand", "eraser"].includes(tool) ? null : tool === "pen" ? "freehand" : tool;
