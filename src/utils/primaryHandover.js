export function getPrimaryHandoverWarning({ hasCurrentPrimary, currentPrimaryOnline }) {
  if (!hasCurrentPrimary) return null;
  if (!currentPrimaryOnline) {
    return "The current Primary appears offline. Unsynchronized points and pending result operations may be lost. Confirm emergency Primary handover?";
  }
  return "The current Primary heartbeat is recent, but synchronization cannot be verified. Unsynchronized points and pending result operations may be lost. Confirm Primary handover?";
}

export function isObsoleteRemoteMatch({ localMatchStatus, remoteIdentity, obsoleteIdentity }) {
  return localMatchStatus === "idle" && Boolean(obsoleteIdentity) && remoteIdentity === obsoleteIdentity;
}
