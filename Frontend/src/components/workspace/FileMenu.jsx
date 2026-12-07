import { useRef, useState } from "react";
import { Download, FileImage, FileJson, FileCode2, Upload, LoaderCircle } from "lucide-react";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../../stores/boardStore.js";
import { toast } from "../../stores/toastStore.js";
import { exportPng, exportSvg, exportJson, importBoardFile } from "../../canvas/boardFiles.js";
import Menu, { MenuItem } from "../ui/Menu.jsx";

// Export the board as PNG, SVG or JSON; editors can also import a JSON file.
export default function FileMenu() {
  const editable = useBoardStore((s) => can(s.role, "editElements"));
  const isEmpty = useBoardStore((s) => s.order.length === 0);
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const run = async (action, label) => {
    if (isEmpty) {
      toast.info("The board is empty, so there is nothing to export yet.");
      return;
    }
    setBusy(true);
    try {
      if (await action()) toast.success(`${label} downloaded`);
    } catch (error) {
      toast.error(error.message || `Could not export the ${label}`);
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (!file) return;

    setBusy(true);
    try {
      const { count, skipped } = await importBoardFile(file);
      const note = skipped > 0 ? ` ${skipped} invalid ${skipped === 1 ? "element was" : "elements were"} skipped.` : "";
      toast.success(`Imported ${count} ${count === 1 ? "element" : "elements"}.${note}`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Menu
        trigger={({ toggle, open }) => (
          <button
            type="button"
            className="icon-btn h-8 w-8"
            onClick={toggle}
            aria-expanded={open}
            aria-haspopup="menu"
            title="Export and import"
            disabled={busy}
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
            <span className="sr-only">Export and import</span>
          </button>
        )}
      >
        <MenuItem icon={FileImage} onClick={() => run(exportPng, "PNG image")}>
          Export as PNG
        </MenuItem>
        <MenuItem icon={FileCode2} onClick={() => run(exportSvg, "SVG image")}>
          Export as SVG
        </MenuItem>
        <MenuItem icon={FileJson} onClick={() => run(exportJson, "board file")}>
          Export as JSON
        </MenuItem>
        {editable && (
          <>
            <div className="my-1 border-t border-zinc-100" role="separator" />
            <MenuItem icon={Upload} onClick={() => inputRef.current?.click()}>
              Import board file…
            </MenuItem>
          </>
        )}
      </Menu>
      <input ref={inputRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
    </>
  );
}
