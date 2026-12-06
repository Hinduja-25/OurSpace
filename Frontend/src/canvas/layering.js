// Layer ordering with fractional zIndex values, so reordering only touches
// the elements that moved instead of renumbering the whole board.

const reorder = {
  forward: (order, selected) => {
    const next = [...order];
    for (let i = next.length - 2; i >= 0; i -= 1) {
      if (selected.has(next[i]) && !selected.has(next[i + 1])) {
        [next[i], next[i + 1]] = [next[i + 1], next[i]];
      }
    }
    return next;
  },
  backward: (order, selected) => {
    const next = [...order];
    for (let i = 1; i < next.length; i += 1) {
      if (selected.has(next[i]) && !selected.has(next[i - 1])) {
        [next[i], next[i - 1]] = [next[i - 1], next[i]];
      }
    }
    return next;
  },
  front: (order, selected) => [...order.filter((id) => !selected.has(id)), ...order.filter((id) => selected.has(id))],
  back: (order, selected) => [...order.filter((id) => selected.has(id)), ...order.filter((id) => !selected.has(id))],
};

// Assigns zIndex values to moved elements so they sit between their new
// unmoved neighbours. Returns [{ id, patch: { zIndex } }] for changed elements.
export const zPatchesForOrder = (newOrder, moved, zOf) => {
  const patches = [];
  let i = 0;

  while (i < newOrder.length) {
    if (!moved.has(newOrder[i])) {
      i += 1;
      continue;
    }

    let j = i;
    while (j < newOrder.length && moved.has(newOrder[j])) j += 1;

    const run = newOrder.slice(i, j);
    const lower = i > 0 ? zOf(newOrder[i - 1]) : null;
    const upper = j < newOrder.length ? zOf(newOrder[j]) : null;

    run.forEach((id, k) => {
      let z;
      if (lower === null && upper === null) z = k;
      else if (lower === null) z = upper - (run.length - k);
      else if (upper === null) z = lower + k + 1;
      else z = lower + ((upper - lower) * (k + 1)) / (run.length + 1);

      if (z !== zOf(id)) patches.push({ id, patch: { zIndex: z } });
    });

    i = j;
  }

  return patches;
};

// direction: "forward" | "backward" | "front" | "back"
export const layerPatches = (direction, order, selectedIds, zOf) => {
  const selected = new Set(selectedIds);
  const newOrder = reorder[direction](order, selected);
  const moved = new Set(newOrder.filter((id, index) => order[index] !== id && selected.has(id)));

  // A selected element can keep its index while its neighbours change, so
  // place every selected element whenever anything moved.
  if (newOrder.some((id, index) => order[index] !== id)) {
    for (const id of selected) moved.add(id);
  }

  return zPatchesForOrder(newOrder, moved, zOf);
};
