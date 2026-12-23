import { deviceDisplayName } from "./deviceModel.js";
import { audioEligible, audioScope, authorizedAdmin, verifiedTournamentLiveData } from "./audioManagement.js";
import { isPrimaryPullConfirmed } from "./deviceAuthority.js";

export function audioDeviceName(device) { return deviceDisplayName(device, device?.id || "Unknown device"); }

export function legacyAudioState({ activeTournament, tournamentError, live, liveError, devices, localDevice, uid, tabGranted, syncStatus, audioBusy }) {
  const tournamentId = activeTournament?.id;
  const liveData = verifiedTournamentLiveData(live, tournamentId);
  const scope = audioScope(liveData?.gameState);
  const assignment = liveData?.audioAssignment;
  const controlsReasons = [];
  if (tabGranted !== true) controlsReasons.push("This tab does not hold the recovery lock. Close the other scoring tab and refresh.");
  if (!authorizedAdmin(localDevice, uid)) controlsReasons.push("An authorized Admin account and device are required.");
  else if (!localDevice?._serverVerified) controlsReasons.push("Waiting for server confirmation of your Admin device.");
  if (syncStatus !== "connected") controlsReasons.push(syncStatus === "error" ? "Device synchronization failed. Reconnect and retry." : "Waiting for server confirmation of registered devices.");
  if (!tournamentId) controlsReasons.push(tournamentError ? "Active tournament could not be verified. Check your connection and permissions." : activeTournament === undefined ? "Waiting for active tournament confirmation." : "No active tournament selected. Activate a tournament first.");
  else if (!liveData) controlsReasons.push(liveError === "permission-denied" ? "Permission denied reading match state." : liveError ? "Match synchronization failed. Reconnect and retry." : "Waiting for server confirmation of match state.");
  if (audioBusy) controlsReasons.push("Legacy audio assignment removal is in progress.");
  const owner = devices.find(device => device.id === assignment?.deviceId);
  const verified = Boolean(liveData && syncStatus === "connected");
  return { liveData, scope, assignment, owner, verified, controlsReasons, canDisable: controlsReasons.length === 0 };
}

// Legacy client compatibility checks only. Admin no longer builds a device list for audio.
export function audioPanelState(input) {
  const { devices, identities, activeTournament } = input;
  const tournamentId = activeTournament?.id;
  const state = legacyAudioState(input);
  const { liveData, scope, assignment, owner, verified, controlsReasons } = state;
  const authority = liveData?.authority;
  const assignmentReasons = [...controlsReasons];
  if (liveData && !scope) assignmentReasons.push("Select a match in Primary Prematch after completing mandatory Pull and confirmation, then wait for the preparation to synchronize.");
  const rows = devices.map(device => {
    const identity = identities?.get(device.id);
    const accountAllowed = !identities || Boolean(identity?.confirmed && !identity.disabled && !identity.deleted && identity.roles?.some(role => ["admin","referee","viewer"].includes(role)) && (device.mode !== "primary" || identity.roles.includes("referee")));
    const eligible = audioEligible(device, authority, tournamentId) && accountAllowed;
    const reasons = [...assignmentReasons];
    if (!accountAllowed) reasons.push("Verify this device has an enabled, approved account with the required role before assigning audio.");
    if (!audioEligible(device, authority, tournamentId)) reasons.push(device.mode === "primary" ? "Primary authority is not confirmed for this tournament. Verify the Primary assignment." : "Only the current Primary or an assigned Projector can receive audio.");
    const pullRequired = eligible && device.mode === "primary" && !isPrimaryPullConfirmed(device, tournamentId);
    return { device, eligible, reasons, canAssign: reasons.length === 0, pullRequired };
  });
  const assigned = Boolean(scope && owner && assignment?.deviceId && assignment.tournamentId === tournamentId && assignment.scope === scope && assignment.mode === owner.mode && rows.some(row => row.device.id === owner.id && row.eligible) && (owner.mode !== "primary" || Number(assignment.authorityEpoch) === Number(authority?.epoch)));
  const summary = !verified ? "Unverified" : assigned ? audioDeviceName(owner) : assignment?.deviceId ? "Assignment needs verification" : "Muted";
  return { ...state, assigned, summary, assignmentReasons, rows };
}
