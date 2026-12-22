export function acquireRecoveryLock(locks, key, onStatus, beforeRelease) {
  let closed = false;
  let release;
  const denied = () => { if (!closed) onStatus(false); };
  if (typeof locks?.request !== "function") {
    queueMicrotask(denied);
    return () => { closed = true; };
  }
  try {
    locks.request("badminton-scoring:" + key, { ifAvailable: true }, async lock => {
      if (closed) return;
      // Hold before notifying so immediate close cannot strand the lock.
      const held = lock ? new Promise(resolve => { release = resolve; }) : null;
      onStatus(Boolean(lock));
      if (held) await held;
    }).catch(denied);
  } catch { queueMicrotask(denied); }
  return () => {
    if (closed) return;
    closed = true;
    if (!release) return; // A denied/inactive tab never releases another tab's lock.
    if (!beforeRelease) { release(); return; }
    // Allow all React cleanup callbacks to cancel publishers first. On orderly
    // unmount, keep ownership until in-flight operations and local durability
    // settle. A failed flush retains the lock until this document closes.
    void Promise.resolve().then(beforeRelease).then(release).catch(() => {});
  };
}
