import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/format.js";

const GAP = 4; // between the trigger and the menu
const MARGIN = 8; // kept free at the viewport edges

/**
 * Where to put a menu of `size` next to `anchor` (both viewport rects) so it
 * stays fully on screen: below the trigger, or above it when there is more
 * room there, and shifted sideways at the edges.
 */
export const placeMenu = (anchor, size, viewport, align = "right") => {
  const below = viewport.height - anchor.bottom - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  const fitsBelow = size.height <= below;
  const top =
    fitsBelow || below >= above ? anchor.bottom + GAP : Math.max(MARGIN, anchor.top - GAP - size.height);

  const preferred = align === "right" ? anchor.right - size.width : anchor.left;
  const left = Math.min(Math.max(MARGIN, preferred), Math.max(MARGIN, viewport.width - size.width - MARGIN));

  // Whatever does not fit scrolls inside the menu.
  const maxHeight = Math.max(120, top >= anchor.bottom ? below : anchor.top - GAP - top);
  return { top, left, maxHeight };
};

// A small dropdown menu. `trigger` receives { open, toggle }.
// The menu is rendered on top of the page, so containers that clip their
// content (overflow: hidden, scrolling lists) never cut it off.
export default function Menu({ trigger, children, align = "right", className }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return undefined;
    }

    const place = () => {
      if (!ref.current || !menuRef.current) return;
      const anchor = ref.current.getBoundingClientRect();
      const { width, height } = menuRef.current.getBoundingClientRect();
      const viewport = { width: window.innerWidth, height: window.innerHeight };
      setPosition(placeMenu(anchor, { width, height: menuRef.current.scrollHeight || height }, viewport, align));
    };

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return undefined;

    const onPointer = (e) => {
      if (!ref.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((value) => !value) })}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className={cn(
              "fixed z-50 min-w-44 max-w-[calc(100vw-16px)] overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg",
              className
            )}
            style={
              position
                ? { top: position.top, left: position.left, maxHeight: position.maxHeight }
                : { top: 0, left: 0, visibility: "hidden" } // measured first, then placed
            }
            onClick={() => setOpen(false)}
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  );
}

export function MenuItem({ icon: Icon, danger, children, ...props }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-zinc-50 focus-visible:bg-zinc-50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40",
        danger ? "text-red-600" : "text-zinc-700"
      )}
      {...props}
    >
      {Icon && <Icon className="h-4 w-4" aria-hidden />}
      {children}
    </button>
  );
}
