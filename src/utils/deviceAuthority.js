export function canWriteLiveState({ device, authority, tournamentId }) {
  if (!device?.id || device.deleted || device.retired || device.mode !== "primary") {
    return { allowed: false, reason: "device-not-primary" };
  }
  if (device.requiresManualPull) {
    return { allowed: false, reason: "manual-pull-required" };
  }
  if (device.primaryAssignmentEpoch != null && Number(device.manualPullConfirmedEpoch) !== Number(device.primaryAssignmentEpoch)) {
    return { allowed: false, reason: "manual-pull-confirmation-required" };
  }
  if (tournamentId && device.authorityTournamentId && device.authorityTournamentId !== tournamentId) {
    return { allowed: false, reason: "wrong-tournament-authority" };
  }
  if (!authority?.deviceId || authority.deviceId !== device.id) {
    return { allowed: false, reason: "authority-owner-mismatch" };
  }
  if (Number(device.authorityEpoch) !== Number(authority.epoch)) {
    return { allowed: false, reason: "obsolete-authority-epoch" };
  }
  return { allowed: true };
}

export function canWritePermanentResult({ device, authority, tournamentId }) {
  return canWriteLiveState({ device, authority, tournamentId });
}

export function isCurrentPrimary({ device, deviceId, authority, tournamentId }) {
  return Boolean(
    !device?.deleted && !device?.retired && device?.mode === "primary" &&
    device?.id === deviceId &&
    authority?.deviceId === deviceId &&
    Number(authority?.epoch) === Number(device?.authorityEpoch) &&
    (!tournamentId || !authority?.tournamentId || authority.tournamentId === tournamentId)
  );
}

export function isPrimaryPullConfirmed(device, tournamentId) {
  if (!device || device.mode !== "primary") return true;
  if (tournamentId && device.authorityTournamentId && device.authorityTournamentId !== tournamentId) return false;
  if (device.primaryAssignmentEpoch == null) return !device.requiresManualPull;
  const epoch = Number(device.primaryAssignmentEpoch);
  return !device.requiresManualPull &&
    Number(device.lastPulledAuthorityEpoch) === epoch &&
    Number(device.manualPullConfirmedEpoch) === epoch;
}

export function nextAuthorityEpoch(authority) {
  return (Number(authority?.epoch) || 0) + 1;
}
