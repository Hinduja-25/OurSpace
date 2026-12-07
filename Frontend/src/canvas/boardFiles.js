import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { boardsApi } from "../api/endpoints.js";
import { errorMessage } from "../api/client.js";
import { getStage } from "./stage.js";
import { contentBounds } from "./viewActions.js";
import { toWire } from "./elementUtils.js";
import { elementsToSvg } from "./svgExport.js";
import { insertElements } from "./insert.js";

// Export (PNG, SVG, JSON) and import (JSON) of the open board.

export const EXPORT_FORMAT = "ourspace";
export const EXPORT_VERSION = 1;
const EXPORT_PADDING = 32;
const MAX_PNG_SIDE = 8192; // stays within every browser's canvas limits
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const board = () => useBoardStore.getState();

const nextFrames = (count) =>
  new Promise((resolve) => {
    const step = (left) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });

export const fileName = (title, extension) => {
  const base = String(title ?? "")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 60);
  return `${base || "board"}.${extension}`;
};

const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Elements in drawing order, as stored on the server.
export const boardSnapshot = () => {
  const { board: info, elements, order } = board();
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    title: info?.title ?? "Untitled board",
    exportedAt: new Date().toISOString(),
    elements: order.map((id) => toWire(elements[id])),
  };
};

export const exportJson = () => {
  const snapshot = boardSnapshot();
  if (snapshot.elements.length === 0) return false;
  download(new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" }), fileName(snapshot.title, "json"));
  return true;
};

export const exportSvg = () => {
  const { elements, board: info } = board();
  const result = elementsToSvg(Object.values(elements), { padding: EXPORT_PADDING });
  if (!result) return false;
  download(new Blob([result.svg], { type: "image/svg+xml" }), fileName(info?.title, "svg"));
  return true;
};

// Renders the whole board (not just the visible part) from the live stage,
// without the grid, selection handles or collaborators' cursors.
export const exportPng = async () => {
  const stage = getStage();
  const bounds = contentBounds();
  if (!stage || !bounds) return false;

  const region = {
    x: bounds.x - EXPORT_PADDING,
    y: bounds.y - EXPORT_PADDING,
    width: Math.ceil(bounds.width + EXPORT_PADDING * 2),
    height: Math.ceil(bounds.height + EXPORT_PADDING * 2),
  };
  const pixelRatio = Math.min(2, MAX_PNG_SIDE / region.width, MAX_PNG_SIDE / region.height);

  const hidden = stage.find(".export-hidden").filter((node) => node.visible());
  const view = { x: stage.x(), y: stage.y(), scaleX: stage.scaleX(), scaleY: stage.scaleY() };
  let rendered;

  try {
    // Large boards mount only on-screen elements; mount them all first.
    useUiStore.getState().setRenderAll(true);
    await nextFrames(2);
    hidden.forEach((node) => node.visible(false));
    stage.setAttrs({ x: -region.x, y: -region.y, scaleX: 1, scaleY: 1 });
    rendered = stage.toCanvas({ x: 0, y: 0, width: region.width, height: region.height, pixelRatio });
  } finally {
    stage.setAttrs(view);
    hidden.forEach((node) => node.visible(true));
    useUiStore.getState().setRenderAll(false);
    stage.batchDraw();
  }

  // Board exports get a white background instead of transparency.
  const output = document.createElement("canvas");
  output.width = rendered.width;
  output.height = rendered.height;
  const context = output.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, output.width, output.height);
  context.drawImage(rendered, 0, 0);

  const blob = await new Promise((resolve) => output.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The image could not be created");
  download(blob, fileName(board().board?.title, "png"));
  return true;
};

/**
 * Imports a board file chosen by the user. The server validates it and gives
 * every element a fresh ID; the result is inserted like any other change
 * (synced live, undoable). Returns { count, skipped }.
 */
export const importBoardFile = async (file) => {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error("This file is too large. Board files can be up to 2 MB.");
  }

  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("This file is not a valid ourSpace board file (JSON).");
  }

  const boardId = board().board?.id;
  let result;
  try {
    result = await boardsApi.prepareImport(boardId, data);
  } catch (error) {
    throw new Error(errorMessage(error, "The file could not be imported"));
  }

  const inserted = insertElements(result.elements);
  if (!inserted) throw new Error("You can't edit this board.");
  return { count: inserted.length, skipped: result.skipped };
};
