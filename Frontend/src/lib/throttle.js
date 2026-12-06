// Calls `fn` at most once every `wait` ms, always with the latest arguments
// (the last call is never lost).
export const throttle = (fn, wait) => {
  let last = 0;
  let timer = null;
  let pendingArgs = null;

  const invoke = () => {
    clearTimeout(timer);
    timer = null;
    last = Date.now();
    const args = pendingArgs;
    pendingArgs = null;
    if (args) fn(...args);
  };

  const throttled = (...args) => {
    pendingArgs = args;
    const remaining = wait - (Date.now() - last);
    if (remaining <= 0) invoke();
    else timer ??= setTimeout(invoke, remaining);
  };

  // Sends a pending call now.
  throttled.flush = () => {
    if (pendingArgs) invoke();
  };

  throttled.cancel = () => {
    clearTimeout(timer);
    timer = null;
    pendingArgs = null;
  };

  return throttled;
};
