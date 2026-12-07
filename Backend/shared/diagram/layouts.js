// Deterministic layouts for diagrams. Pure functions: the same input always
// gives the same positions, so templates and AI diagrams look the same for
// everyone.
//
// Nodes are { key, width, height, ... }. Every layout returns a Map from node
// key to the node's top-left { x, y }.

// ---------------------------------------------------------------------------
// Layered (flowcharts, trees, org charts, architecture)

// Removes edges that would close a cycle (found by depth-first search), so
// ranks can be assigned. Returns the remaining edges as an adjacency map.
const acyclicEdges = (keys, edges) => {
  const out = new Map(keys.map((k) => [k, []]));
  for (const { from, to } of edges) {
    if (from !== to && out.has(from) && out.has(to) && !out.get(from).includes(to)) out.get(from).push(to);
  }

  const hasIncoming = new Set(edges.map((e) => e.to));
  const roots = [...keys.filter((k) => !hasIncoming.has(k)), ...keys];
  const state = new Map(); // 1 = on the current path, 2 = done
  const dag = new Map(keys.map((k) => [k, []]));

  const visit = (start) => {
    const stack = [[start, 0]];
    state.set(start, 1);

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const [key, index] = top;
      const targets = out.get(key);

      if (index >= targets.length) {
        state.set(key, 2);
        stack.pop();
        continue;
      }

      top[1] += 1;
      const target = targets[index];
      if (state.get(target) === 1) continue; // back edge
      dag.get(key).push(target);
      if (!state.has(target)) {
        state.set(target, 1);
        stack.push([target, 0]);
      }
    }
  };

  for (const key of roots) if (!state.has(key)) visit(key);
  return dag;
};

// Longest-path ranks: every edge points to a later rank.
const assignRanks = (keys, dag) => {
  const indegree = new Map(keys.map((k) => [k, 0]));
  for (const targets of dag.values()) for (const t of targets) indegree.set(t, indegree.get(t) + 1);

  const rank = new Map(keys.map((k) => [k, 0]));
  const queue = keys.filter((k) => indegree.get(k) === 0);

  while (queue.length > 0) {
    const key = queue.shift();
    for (const t of dag.get(key)) {
      rank.set(t, Math.max(rank.get(t), rank.get(key) + 1));
      indegree.set(t, indegree.get(t) - 1);
      if (indegree.get(t) === 0) queue.push(t);
    }
  }

  return rank;
};

// Orders nodes within each layer by the average position of their
// neighbours (barycentre heuristic), which reduces edge crossings.
const orderLayers = (layers, dag) => {
  const preds = new Map();
  for (const [from, targets] of dag) {
    for (const to of targets) {
      if (!preds.has(to)) preds.set(to, []);
      preds.get(to).push(from);
    }
  }

  const position = new Map();
  const index = () => {
    for (const layer of layers) layer.forEach((key, i) => position.set(key, (i + 0.5) / layer.length));
  };
  index();

  const sweep = (layer, neighbours) => {
    const bary = new Map(
      layer.map((key) => {
        const list = (neighbours.get(key) ?? []).filter((n) => position.has(n));
        const value = list.length ? list.reduce((sum, n) => sum + position.get(n), 0) / list.length : position.get(key);
        return [key, value];
      })
    );
    layer.sort((a, b) => bary.get(a) - bary.get(b));
  };

  for (let pass = 0; pass < 4; pass += 1) {
    for (let r = 1; r < layers.length; r += 1) sweep(layers[r], preds);
    index();
    for (let r = layers.length - 2; r >= 0; r -= 1) sweep(layers[r], dag);
    index();
  }
};

export const layeredLayout = (nodes, edges, { direction = "TB", rankGap = 80, nodeGap = 48 } = {}) => {
  const keys = nodes.map((n) => n.key);
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const dag = acyclicEdges(keys, edges);
  const rank = assignRanks(keys, dag);

  const layers = [];
  for (const key of keys) {
    const r = rank.get(key);
    (layers[r] ??= []).push(key);
  }
  const filled = layers.filter(Boolean);
  orderLayers(filled, dag);

  const horizontal = direction === "LR";
  const along = (n) => (horizontal ? n.width : n.height); // size in the rank direction
  const across = (n) => (horizontal ? n.height : n.width);

  const layerSpans = filled.map((layer) => layer.reduce((sum, k) => sum + across(byKey.get(k)), 0) + nodeGap * (layer.length - 1));
  const widest = Math.max(...layerSpans);
  const positions = new Map();
  let offset = 0;

  filled.forEach((layer, r) => {
    const depth = Math.max(...layer.map((k) => along(byKey.get(k))));
    let cursor = (widest - layerSpans[r]) / 2;

    for (const key of layer) {
      const node = byKey.get(key);
      const rankPos = offset + (depth - along(node)) / 2;
      positions.set(key, horizontal ? { x: rankPos, y: cursor } : { x: cursor, y: rankPos });
      cursor += across(node) + nodeGap;
    }

    offset += depth + rankGap;
  });

  return positions;
};

// ---------------------------------------------------------------------------
// Radial (mind maps, brainstorms)

export const radialLayout = (nodes, edges, { root, ringGap = 70 } = {}) => {
  const keys = nodes.map((n) => n.key);
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const rootKey = byKey.has(root) ? root : keys[0];

  const adjacency = new Map(keys.map((k) => [k, []]));
  for (const { from, to } of edges) {
    if (adjacency.has(from) && adjacency.has(to) && from !== to) {
      adjacency.get(from).push(to);
      adjacency.get(to).push(from);
    }
  }

  // Breadth-first tree from the root.
  const children = new Map(keys.map((k) => [k, []]));
  const depth = new Map([[rootKey, 0]]);
  const queue = [rootKey];
  while (queue.length > 0) {
    const key = queue.shift();
    for (const next of adjacency.get(key)) {
      if (depth.has(next)) continue;
      depth.set(next, depth.get(key) + 1);
      children.get(key).push(next);
      queue.push(next);
    }
  }

  const leaves = new Map();
  const countLeaves = (key) => {
    const kids = children.get(key);
    const count = kids.length === 0 ? 1 : kids.reduce((sum, k) => sum + countLeaves(k), 0);
    leaves.set(key, count);
    return count;
  };
  countLeaves(rootKey);

  // Ring radii grow with the largest node on each ring.
  const maxDepth = Math.max(...depth.values());
  const radius = [0];
  const rootNode = byKey.get(rootKey);
  for (let d = 1; d <= maxDepth; d += 1) {
    const ring = keys.filter((k) => depth.get(k) === d).map((k) => byKey.get(k));
    const previousRing = d === 1 ? [rootNode] : keys.filter((k) => depth.get(k) === d - 1).map((k) => byKey.get(k));
    const reach = (list) => Math.max(...list.map((n) => Math.hypot(n.width, n.height) / 2));
    const circumference = ring.reduce((sum, n) => sum + Math.max(n.width, n.height) + 24, 0);
    radius[d] = Math.max(radius[d - 1] + reach(previousRing) + reach(ring) + ringGap, circumference / (2 * Math.PI));
  }

  const centers = new Map([[rootKey, { x: 0, y: 0 }]]);
  const place = (key, start, span) => {
    let angle = start;
    for (const child of children.get(key)) {
      const share = (span * leaves.get(child)) / leaves.get(key);
      const mid = angle + share / 2;
      const r = radius[depth.get(child)];
      centers.set(child, { x: Math.cos(mid) * r, y: Math.sin(mid) * r });
      place(child, angle, share);
      angle += share;
    }
  };
  place(rootKey, -Math.PI / 2 - Math.PI / Math.max(children.get(rootKey).length, 1), 2 * Math.PI);

  const positions = new Map();
  for (const [key, c] of centers) {
    const n = byKey.get(key);
    positions.set(key, { x: c.x - n.width / 2, y: c.y - n.height / 2 });
  }

  // Anything not connected to the root goes in a row underneath.
  const unplaced = keys.filter((k) => !positions.has(k));
  if (unplaced.length > 0) {
    const bottom = Math.max(...[...positions.entries()].map(([k, p]) => p.y + byKey.get(k).height)) + ringGap;
    let x = 0;
    for (const key of unplaced) {
      positions.set(key, { x, y: bottom });
      x += byKey.get(key).width + 24;
    }
  }

  return positions;
};

// ---------------------------------------------------------------------------
// Grid

export const gridLayout = (nodes, { columns, gap = 24 } = {}) => {
  const cols = Math.max(1, columns ?? Math.ceil(Math.sqrt(nodes.length)));
  const cellW = Math.max(...nodes.map((n) => n.width), 0);
  const rowHeights = [];
  nodes.forEach((n, i) => {
    const row = Math.floor(i / cols);
    rowHeights[row] = Math.max(rowHeights[row] ?? 0, n.height);
  });

  const positions = new Map();
  nodes.forEach((n, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const y = rowHeights.slice(0, row).reduce((sum, h) => sum + h + gap, 0);
    positions.set(n.key, { x: col * (cellW + gap), y });
  });
  return positions;
};

// ---------------------------------------------------------------------------
// Sections (kanban columns, SWOT quadrants, retrospectives)

/**
 * Lays out titled sections in a grid, each holding its nodes (node.section
 * is the section key) in a small grid of its own. All sections share one size.
 * Returns { positions, sections: Map(sectionKey -> { x, y, width, height }) }.
 */
export const sectionsLayout = (
  nodes,
  sectionList,
  { columns, nodeColumns = 1, gap = 16, padding = 20, headerHeight = 52, sectionGap = 24, minWidth = 240, minHeight = 200 } = {}
) => {
  const cols = Math.max(1, columns ?? sectionList.length);

  const inner = sectionList.map((section) => {
    const members = nodes.filter((n) => n.section === section.key);
    const perRow = Math.max(1, section.columns ?? nodeColumns);
    const cellW = Math.max(0, ...members.map((n) => n.width));
    const cellH = Math.max(0, ...members.map((n) => n.height));
    const rows = Math.ceil(members.length / perRow);
    const usedCols = Math.min(perRow, Math.max(members.length, 1));
    return {
      section,
      members,
      perRow,
      cellW,
      cellH,
      width: padding * 2 + usedCols * cellW + (usedCols - 1) * gap,
      height: headerHeight + padding + rows * cellH + Math.max(rows - 1, 0) * gap,
    };
  });

  const width = Math.max(minWidth, ...inner.map((s) => s.width));
  const height = Math.max(minHeight, ...inner.map((s) => s.height));
  const positions = new Map();
  const sections = new Map();

  inner.forEach((s, i) => {
    const x = (i % cols) * (width + sectionGap);
    const y = Math.floor(i / cols) * (height + sectionGap);
    sections.set(s.section.key, { x, y, width, height });

    const contentWidth = Math.min(s.perRow, Math.max(s.members.length, 1)) * (s.cellW + gap) - gap;
    const left = x + (width - contentWidth) / 2;
    s.members.forEach((n, j) => {
      positions.set(n.key, {
        x: left + (j % s.perRow) * (s.cellW + gap),
        y: y + headerHeight + Math.floor(j / s.perRow) * (s.cellH + gap),
      });
    });
  });

  return { positions, sections };
};
