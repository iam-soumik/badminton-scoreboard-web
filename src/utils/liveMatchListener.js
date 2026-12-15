// Ordinary Standby is driven by the existing device assignment subscription.
// An unresolved journal is the only exception: it needs fresh server evidence.
export function shouldWatchScoreboardLive({ mode, recoveryPending = false, tabGranted = true }) {
  return mode !== "standby" || (tabGranted === true && recoveryPending);
}

// The same readiness gate controls scoring and the Phase 7 bracket lease.
export function scoreboardPrimaryReady({ recoveryReady, authorityMatchesDevice, primaryAssignmentPending, device, pullStatus }) {
  return Boolean(recoveryReady && authorityMatchesDevice && !primaryAssignmentPending &&
    device?.mode === "primary" && (device.primaryAssignmentEpoch == null || pullStatus === "confirmed"));
}

export function subscribeToLiveMatch({ subscribe, ref, onData, onError, mode, recoveryPending, tabGranted }) {
  if (!shouldWatchScoreboardLive({ mode, recoveryPending, tabGranted })) return () => {};
  let closed = false;
  const unsubscribe = subscribe(ref, { includeMetadataChanges: true },
    snap => { if (!closed) onData(snap); }, error => { if (!closed) onError?.(error); });
  return () => {
    if (closed) return;
    closed = true;
    unsubscribe?.();
  };
}
