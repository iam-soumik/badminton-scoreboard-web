import { useEffect, useState } from "react";
import { acquireRecoveryLock } from "./recoveryTabLock";
export function useRecoveryTabLock(scope) {
  const key = scope ? JSON.stringify([scope.projectId, scope.deviceId]) : null;
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!key) return;
    // Defer the lock request until Strict Mode's discarded effect has cleaned up.
    let closed = false, release;
    queueMicrotask(() => {
      if (!closed) release = acquireRecoveryLock(navigator.locks, key, granted => {
        if (!closed) setStatus({ key, granted });
      });
    });
    return () => { closed = true; release?.(); };
  }, [key]);
  return status?.key === key ? status.granted : null;
}
