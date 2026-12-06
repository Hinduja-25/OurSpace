// Serializes async work per key (board ID) inside this process.
// Writes to one board run one after another, which keeps version checks simple;
// writes to different boards still run concurrently.

const tails = new Map();

export const withBoardLock = async (key, task) => {
  const previous = tails.get(key) ?? Promise.resolve();

  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });

  const tail = previous.then(() => current);
  tails.set(key, tail);

  await previous;

  try {
    return await task();
  } finally {
    release();
    if (tails.get(key) === tail) {
      tails.delete(key);
    }
  }
};
