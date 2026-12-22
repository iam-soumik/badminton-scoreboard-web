import { useEffect, useState } from "react";
import { flushDeviceRecovery } from "./durableRecovery.js";
import { updateGate } from "./useUpdateGate.js";
import { acquireRecoveryLock } from "./recoveryTabLock";
export function useRecoveryTabLock(scope) {
  const key = scope ? JSON.stringify([scope.projectId, scope.deviceId]) : null;
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!key) return;
    // Defer the lock request until Strict Mode's discarded effect has cleaned up.
    let closed = false, release;
    queueMicrotask(() => {
      if (closed) return;
      let locks;
      try { locks = navigator.locks; } catch { /* fail closed */ }
      release = acquireRecoveryLock(locks, key, granted => {
        if (!closed) setStatus({ key, granted });
      }, async () => {
        await updateGate.whenOperationsIdle();
        await flushDeviceRecovery(...JSON.parse(key));
      });
    });
    return () => { closed = true; release?.(); };
  }, [key]);
  return status?.key === key ? status.granted : null;
}
