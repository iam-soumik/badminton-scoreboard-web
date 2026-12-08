export function acquireRecoveryLock(locks, key, onStatus) {
  let closed = false;
  let release;
  if (!locks) {
    queueMicrotask(() => { if (!closed) onStatus(false); });
    return () => { closed = true; };
  }
  locks.request("badminton-scoring:" + key, { ifAvailable: true }, async lock => {
    if (closed) return;
    // Hold before notifying so immediate close cannot strand the lock.
    const held = lock ? new Promise(resolve => { release = resolve; }) : null;
    onStatus(Boolean(lock));
    if (held) await held;
  }).catch(() => { if (!closed) onStatus(false); });
  return () => { closed = true; release?.(); };
}
