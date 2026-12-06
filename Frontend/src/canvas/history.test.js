import { describe, it, expect } from "vitest";
import { History, planHistoryApply } from "./history.js";

const rect = (id, extra = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, ...extra });

describe("History", () => {
  it("moves entries between undo and redo stacks", () => {
    const history = new History();
    history.record([{ id: "a", before: null, after: rect("a") }]);

    expect(history.canUndo).toBe(true);
    const entry = history.takeUndo();
    expect(entry.changes[0].id).toBe("a");
    expect(history.canRedo).toBe(true);

    history.takeRedo();
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
  });

  it("clears redo when a new change is recorded", () => {
    const history = new History();
    history.record([{ id: "a", before: null, after: rect("a") }]);
    history.takeUndo();
    history.record([{ id: "b", before: null, after: rect("b") }]);
    expect(history.canRedo).toBe(false);
  });

  it("merges rapid edits with the same key, keeping the original before-values", () => {
    let now = 0;
    const history = new History({ now: () => now });

    history.record([{ id: "a", before: { opacity: 1 }, after: { opacity: 0.8 } }], { mergeKey: "opacity" });
    now = 300;
    history.record([{ id: "a", before: { opacity: 0.8 }, after: { opacity: 0.5 } }], { mergeKey: "opacity" });

    expect(history.undoStack).toHaveLength(1);
    expect(history.undoStack[0].changes[0]).toEqual({ id: "a", before: { opacity: 1 }, after: { opacity: 0.5 } });

    now = 5000;
    history.record([{ id: "a", before: { opacity: 0.5 }, after: { opacity: 0.2 } }], { mergeKey: "opacity" });
    expect(history.undoStack).toHaveLength(2);
  });

  it("caps its length", () => {
    const history = new History({ limit: 3 });
    for (let i = 0; i < 5; i += 1) history.record([{ id: `e${i}`, before: null, after: rect(`e${i}`) }]);
    expect(history.undoStack.map((e) => e.changes[0].id)).toEqual(["e2", "e3", "e4"]);
  });
});

describe("planHistoryApply", () => {
  it("undoes a create by deleting, and redoes it by recreating", () => {
    const entry = { changes: [{ id: "a", before: null, after: rect("a") }] };

    expect(planHistoryApply(entry, "undo", { a: rect("a") }).deletes).toEqual(["a"]);
    expect(planHistoryApply(entry, "redo", {}).creates).toEqual([rect("a")]);
  });

  it("undoes a delete by restoring the element", () => {
    const entry = { changes: [{ id: "a", before: rect("a"), after: null }] };
    expect(planHistoryApply(entry, "undo", {}).creates).toEqual([rect("a")]);
  });

  it("reverts own field changes", () => {
    const entry = { changes: [{ id: "a", before: { x: 0, fill: "#fff" }, after: { x: 50, fill: "#000" } }] };
    const plan = planHistoryApply(entry, "undo", { a: rect("a", { x: 50, fill: "#000" }) });
    expect(plan.updates).toEqual([{ id: "a", patch: { x: 0, fill: "#fff" } }]);
    expect(plan.skipped).toBe(0);
  });

  it("skips fields a collaborator changed since, and keeps theirs", () => {
    const entry = { changes: [{ id: "a", before: { x: 0, fill: "#fff" }, after: { x: 50, fill: "#000" } }] };
    // Someone else recoloured the element afterwards.
    const plan = planHistoryApply(entry, "undo", { a: rect("a", { x: 50, fill: "#f00" }) });
    expect(plan.updates).toEqual([{ id: "a", patch: { x: 0 } }]);
    expect(plan.skipped).toBe(1);
  });

  it("skips elements deleted by someone else", () => {
    const entry = { changes: [{ id: "a", before: { x: 0 }, after: { x: 50 } }] };
    const plan = planHistoryApply(entry, "undo", {});
    expect(plan.updates).toEqual([]);
    expect(plan.skipped).toBe(1);
  });

  it("compares point arrays by value", () => {
    const entry = { changes: [{ id: "p", before: { points: [0, 0, 1, 1] }, after: { points: [0, 0, 2, 2] } }] };
    const plan = planHistoryApply(entry, "undo", { p: { id: "p", type: "line", points: [0, 0, 2, 2] } });
    expect(plan.updates).toEqual([{ id: "p", patch: { points: [0, 0, 1, 1] } }]);
  });

  it("undoes multi-element changes in reverse order", () => {
    const entry = {
      changes: [
        { id: "a", before: null, after: rect("a") },
        { id: "b", before: null, after: rect("b") },
      ],
    };
    expect(planHistoryApply(entry, "undo", { a: rect("a"), b: rect("b") }).deletes).toEqual(["b", "a"]);
  });
});
