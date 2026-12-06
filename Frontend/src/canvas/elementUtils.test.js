import { describe, it, expect } from "vitest";
import {
  toWire,
  pick,
  cloneElements,
  expandGroups,
  connectorsAttachedTo,
  connectorsBetween,
  topmostBoxAt,
  normalizeRotation,
  sortOrder,
} from "./elementUtils.js";
import { layerPatches } from "./layering.js";
import { connectorPoints, getBounds, unionBounds } from "@shared/geometry.js";
import { fitBounds, zoomAt, screenToWorld } from "./viewport.js";
import { parseJoinInput } from "../lib/joinInput.js";

const rect = (id, extra = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 100, height: 50, zIndex: 0, ...extra });

describe("element helpers", () => {
  it("strips server-managed fields for the wire", () => {
    const wire = toWire({ ...rect("a"), version: 3, createdBy: "u1", updatedBy: "u2" });
    expect(wire).toEqual(rect("a"));
  });

  it("uses reset values for attributes that were never set", () => {
    expect(pick(rect("a"), ["locked", "groupId", "x"])).toEqual({ locked: false, groupId: null, x: 0 });
  });

  it("clones with fresh IDs, remapped connectors and new groups", () => {
    let n = 0;
    const createId = () => `new${(n += 1)}`;
    const els = [
      rect("a", { groupId: "g1" }),
      rect("b", { groupId: "g1" }),
      { id: "c", type: "arrow", x: 0, y: 0, points: [0, 0, 1, 1], sourceId: "a", targetId: "z" },
    ];

    const copies = cloneElements(els, { createId, offset: 10, zStart: 5 });
    expect(copies.map((c) => c.id)).toEqual(["new1", "new2", "new3"]);
    expect(copies[0].groupId).toBe(copies[1].groupId);
    expect(copies[0].groupId).not.toBe("g1");
    expect(copies[2].sourceId).toBe("new1");
    expect(copies[2].targetId).toBe("z"); // not copied, keeps original
    expect(copies[0]).toMatchObject({ x: 10, y: 10, zIndex: 5 });
  });

  it("expands selections to whole groups", () => {
    const elements = { a: rect("a", { groupId: "g" }), b: rect("b", { groupId: "g" }), c: rect("c") };
    expect(expandGroups(["a"], elements).sort()).toEqual(["a", "b"]);
    expect(expandGroups(["c"], elements)).toEqual(["c"]);
  });

  it("finds connectors attached to or between elements", () => {
    const elements = {
      a: rect("a"),
      b: rect("b"),
      c: rect("c"),
      ab: { id: "ab", type: "arrow", sourceId: "a", targetId: "b" },
      bc: { id: "bc", type: "line", sourceId: "b", targetId: "c" },
    };
    expect(connectorsAttachedTo(["a"], elements)).toEqual(["ab"]);
    expect(connectorsBetween(["a", "b"], elements)).toEqual(["ab"]);
  });

  it("hit-tests the topmost box", () => {
    const elements = { a: rect("a"), b: rect("b", { x: 50 }) };
    expect(topmostBoxAt({ x: 60, y: 10 }, ["a", "b"], elements)).toBe("b");
    expect(topmostBoxAt({ x: 10, y: 10 }, ["a", "b"], elements)).toBe("a");
    expect(topmostBoxAt({ x: 500, y: 500 }, ["a", "b"], elements)).toBeNull();
  });

  it("keeps rotation in range", () => {
    expect(normalizeRotation(370)).toBe(10);
    expect(normalizeRotation(270)).toBe(-90);
  });

  it("sorts by zIndex, then ID", () => {
    expect(sortOrder({ a: rect("a", { zIndex: 2 }), b: rect("b", { zIndex: 1 }), c: rect("c", { zIndex: 1 }) })).toEqual([
      "b",
      "c",
      "a",
    ]);
  });
});

describe("layering", () => {
  const z = { a: 1, b: 2, c: 3, d: 4 };
  const zOf = (id) => z[id];
  const order = ["a", "b", "c", "d"];

  const apply = (patches) => {
    const next = { ...z };
    for (const { id, patch } of patches) next[id] = patch.zIndex;
    return Object.keys(next).sort((x, y) => next[x] - next[y]);
  };

  it("brings forward by one step", () => {
    expect(apply(layerPatches("forward", order, ["b"], zOf))).toEqual(["a", "c", "b", "d"]);
  });

  it("sends backward by one step", () => {
    expect(apply(layerPatches("backward", order, ["c"], zOf))).toEqual(["a", "c", "b", "d"]);
  });

  it("brings to front and sends to back, keeping relative order", () => {
    expect(apply(layerPatches("front", order, ["a", "c"], zOf))).toEqual(["b", "d", "a", "c"]);
    expect(apply(layerPatches("back", order, ["b", "d"], zOf))).toEqual(["b", "d", "a", "c"]);
  });

  it("changes nothing when already at the top", () => {
    expect(layerPatches("forward", order, ["d"], zOf)).toEqual([]);
  });

  it("only touches the selected elements", () => {
    const patches = layerPatches("front", order, ["a"], zOf);
    expect(patches.map((p) => p.id)).toEqual(["a"]);
  });
});

describe("geometry", () => {
  it("computes bounds of point-based elements", () => {
    expect(getBounds({ type: "line", x: 10, y: 10, points: [0, 0, -5, 20] })).toEqual({
      x: 5,
      y: 10,
      width: 5,
      height: 20,
    });
  });

  it("anchors connectors to the edges of attached elements", () => {
    const elements = { a: rect("a"), b: rect("b", { x: 300 }) };
    const arrow = { type: "arrow", x: 0, y: 0, points: [0, 0, 1, 1], sourceId: "a", targetId: "b" };
    expect(connectorPoints(arrow, elements)).toEqual([100, 25, 300, 25]);
  });

  it("uses stored points for free ends", () => {
    const elements = { a: rect("a") };
    const arrow = { type: "arrow", x: 0, y: 0, points: [0, 0, 400, 25], sourceId: "a" };
    expect(connectorPoints(arrow, elements)).toEqual([100, 25, 400, 25]);
  });

  it("unions bounds", () => {
    expect(unionBounds([rect("a"), rect("b", { x: 200, y: 100 })])).toEqual({ x: 0, y: 0, width: 300, height: 150 });
    expect(unionBounds([])).toBeNull();
  });
});

describe("viewport", () => {
  it("zooms around a fixed screen point", () => {
    const vp = zoomAt({ x: 0, y: 0, scale: 1 }, { x: 100, y: 100 }, 2);
    expect(screenToWorld({ x: 100, y: 100 }, vp)).toEqual({ x: 100, y: 100 });
    expect(vp.scale).toBe(2);
  });

  it("fits content in the stage", () => {
    const vp = fitBounds({ x: 0, y: 0, width: 200, height: 100 }, { width: 600, height: 400 }, { padding: 0, maxScale: 10 });
    expect(vp.scale).toBe(3);
    expect(screenToWorld({ x: 300, y: 200 }, vp)).toEqual({ x: 100, y: 50 });
  });

  it("never zooms past the maximum when fitting", () => {
    const vp = fitBounds({ x: 0, y: 0, width: 10, height: 10 }, { width: 1000, height: 1000 }, { padding: 0, maxScale: 10 });
    expect(vp.scale).toBe(4);
  });
});

describe("parseJoinInput", () => {
  const token = "A".repeat(43);

  it("accepts invitation links and raw codes", () => {
    expect(parseJoinInput(`https://app.example/join/${token}`)).toEqual({ type: "invite", token });
    expect(parseJoinInput(`  ${token} `)).toEqual({ type: "invite", token });
  });

  it("accepts board links and IDs", () => {
    const id = "64b7f0c2a1b2c3d4e5f60718";
    expect(parseJoinInput(`http://localhost:5173/b/${id}`)).toEqual({ type: "board", id });
    expect(parseJoinInput(id)).toEqual({ type: "board", id });
  });

  it("rejects anything else", () => {
    expect(parseJoinInput("hello world")).toBeNull();
    expect(parseJoinInput("")).toBeNull();
  });
});
