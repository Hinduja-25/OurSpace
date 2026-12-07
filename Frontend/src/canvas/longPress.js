// Detects a long press (touch or pen held still) and calls `onPress` with the
// press details. Moving more than a few pixels, lifting, or a second finger
// cancels it.

export const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

export const createLongPress = (onPress, { delay = LONG_PRESS_MS, timers = globalThis } = {}) => {
  let press = null;
  let firedAt = 0;

  const cancel = () => {
    if (press) timers.clearTimeout(press.timer);
    press = null;
  };

  return {
    start(details) {
      cancel();
      press = {
        ...details,
        timer: timers.setTimeout(() => {
          const fired = press;
          press = null;
          firedAt = Date.now();
          onPress(fired);
        }, delay),
      };
    },

    move(clientX, clientY) {
      if (press && Math.hypot(clientX - press.clientX, clientY - press.clientY) > MOVE_TOLERANCE) cancel();
    },

    cancel,

    // Browsers that also send their own context menu event after a long press
    // use this to ignore it.
    recentlyFired: () => Date.now() - firedAt < 1000,

    isPending: () => press !== null,
  };
};
