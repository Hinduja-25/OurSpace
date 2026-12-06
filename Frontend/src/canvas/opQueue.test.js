import { describe, it, expect } from "vitest";
import { OpQueue, entriesToOps } from "./opQueue.js";

const el = (id, extra = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, ...extra });

describe("OpQueue coalescing", () => {
  it("folds edits into a pending create", () => {
    const q = new OpQueue();
    q.create(el("a"));
    q.update("a", { x: 5 });
    q.update("a", { fill: "#000" });

    expect(q.drain()).toEqual([{ id: "a", kind: "create", element: el("a", { x: 5, fill: "#000" }) }]);
  });

  it("merges consecutive updates", () => {
    const q = new OpQueue();
    q.update("a", { x: 1 });
    q.update("a", { x: 2, y: 3 });
    expect(q.drain()).toEqual([{ id: "a", kind: "update", patch: { x: 2, y: 3 } }]);
  });

  it("drops a create that is deleted before being sent", () => {
    const q = new OpQueue();
    q.create(el("a"));
    q.delete("a");
    expect(q.size).toBe(0);
  });

  it("replaces pending updates with a delete", () => {
    const q = new OpQueue();
    q.update("a", { x: 1 });
    q.delete("a");
    expect(q.drain()).toEqual([{ id: "a", kind: "delete" }]);
  });

  it("turns delete followed by create into a recreate", () => {
    const q = new OpQueue();
    q.delete("a");
    q.create(el("a"));
    expect(q.drain()[0].kind).toBe("recreate");
  });

  it("drains at most the requested number of operations", () => {
    const q = new OpQueue();
    for (let i = 0; i < 5; i += 1) q.update(`e${i}`, { x: i });
    expect(q.drain(3)).toHaveLength(3);
    expect(q.size).toBe(2);
  });
});

describe("entriesToOps", () => {
  let n = 0;
  const helpers = {
    createOpId: () => `op${(n += 1)}`,
    toWire: (element) => element,
    versionOf: (id) => ({ a: 4 })[id],
  };

  it("uses the last confirmed version as baseVersion", () => {
    const [op] = entriesToOps([{ id: "a", kind: "update", patch: { x: 1 } }], helpers);
    expect(op).toMatchObject({ kind: "update", elementId: "a", baseVersion: 4, patch: { x: 1 } });
  });

  it("expands a recreate into delete then create", () => {
    const ops = entriesToOps([{ id: "b", kind: "recreate", element: el("b") }], helpers);
    expect(ops.map((op) => op.kind)).toEqual(["delete", "create"]);
  });
});
