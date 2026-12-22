// A local, in-memory reload interlock. It is not scoring/authority policy and
// performs no Firestore operations. Existing screens supply their actual state.
import { isPrimaryPullConfirmed } from "./deviceAuthority.js";

export function matchUpdateReason(game) {
  if (game?.matchStatus === "live") return "A match is live. Finish the match before updating.";
  if (game?.matchStatus === "paused") return "A match is paused. Finish the match before updating.";
  if (game && !["idle", "finished"].includes(game.matchStatus)) return "Match status is not verified.";
  return "";
}

export function deviceUpdatePolicy({ device, deviceReady, tabGranted, screen, online }) {
  if (!online) return { reason: "Reconnect before updating." };
  if (!deviceReady || !device?._serverVerified || tabGranted !== true) return { reason: "Device assignment or recovery lock is not verified." };
  if (!["primary", "active", "standby", "projector"].includes(device.mode)) return { reason: "Device mode is not verified." };
  if (device.mode === "primary" && !isPrimaryPullConfirmed(device, device.authorityTournamentId)) return { reason: "Complete mandatory Pull and operator confirmation on the assigned Primary device’s Scoreboard." };
  if (device.mode === "primary" && screen !== "scoreboard") return { reason: "Open the Primary scoreboard to verify authority, synchronization and results." };
  if (["scoreboard", "projector"].includes(screen)) return { requireMatch: true };
  // Management forms may contain drafts, fresh authority checks and mutations.
  // Complete them and return to the menu; asynchronous mutations also hold a
  // global lease even if the operator navigates away mid-request.
  if (screen !== "menu") return { reason: "Finish or leave this operation screen before updating." };
  if (device.mode !== "standby") return { reason: "Open the scoreboard to verify that no match is in progress." };
  return {};
}

export function scoreboardUpdateReason({ device, passiveStandby, recoveryLoaded, blockedRecovery, localSaveStatus, recoveryPending, activeTournament,
  liveVerified, hydrated, primaryReady, primaryPullStage, pullStatus, authorityConflict, game, syncStatus, queueStatus, resultSyncStatus, resultDeletePending, resultInFlight }) {
  if (recoveryPending || blockedRecovery) return "Resolve durable local recovery before updating.";
  if (activeTournament === undefined || (activeTournament && !activeTournament._serverVerified)) return "Active tournament is not server verified.";
  if (passiveStandby && device?.mode === "standby") return activeTournament && (!recoveryLoaded || localSaveStatus === "failed") ? "Local recovery has not been verified." : "";
  const matchReason = matchUpdateReason(game); if (matchReason) return matchReason;
  if (device?.mode === "primary") {
    if (primaryPullStage === "confirm" || pullStatus === "pulled" || pullStatus === "confirming") return "On Scoreboard, review and Confirm Restored State before updating.";
    if (primaryPullStage === "pull" || (pullStatus && pullStatus !== "confirmed")) return "Complete mandatory Pull on Scoreboard before updating.";
    if (authorityConflict || !primaryReady) return "Primary authority or local recovery is not ready.";
    if (localSaveStatus !== "saved") return "Local recovery is not durably saved.";
    if (queueStatus !== "synced" || !["synced", "connected"].includes(syncStatus)) return "Live-state synchronization is pending, failed or unverified.";
    if (resultDeletePending || resultSyncStatus === "delete-failed" || resultSyncStatus === "deleted") return "Finish result deletion or recompletion before updating.";
    if (resultInFlight || !["none", "saved"].includes(resultSyncStatus) || (game?.matchStatus === "finished" && resultSyncStatus !== "saved")) return "Match result acknowledgement is pending or failed.";
  }
  if (activeTournament && (!liveVerified || !hydrated)) return "Live match status is not server verified.";
  return "";
}

export function displayUpdateReason({ activeTournament, tournamentError, syncStatus, game, audioBusy }) {
  if (audioBusy) return "Wait for audio playback or initialization to finish.";
  const reason = matchUpdateReason(game); if (reason) return reason;
  if (tournamentError || activeTournament === undefined || (activeTournament && (!activeTournament._serverVerified || syncStatus !== "connected"))) return "Display match status is not server verified.";
  return "";
}

export function createUpdateGate({ online = () => true, localReason = () => "", audioBusy = () => false } = {}) {
  const readers = new Map(), navigationReaders = new Map(), operations = new Map(), subscribers = new Set(), navigationSubscribers = new Set(), idleWaiters = new Set();
  let previous, previousNavigation;
  function reason() {
    try {
      if (!online()) return "Reconnect before updating.";
      if (operations.size) return `Wait for ${operations.values().next().value} to finish.`;
      const auth = readers.get("auth")?.read();
      if (!auth || auth === "blocked") return "Authentication and update safety are not verified.";
      if (auth === "authorized") {
        const device = readers.get("device")?.read();
        if (!device) return "Device state is not verified.";
        if (device.reason) return device.reason;
        if (device.requireMatch) {
          const tournament = readers.get("tournament");
          if (!tournament) return "Active tournament is not verified.";
          const scopeBlock = tournament.read(); if (scopeBlock) return scopeBlock;
          const match = readers.get("match");
          if (!match) return "Match state is not verified.";
          const block = match.read(); if (block) return block;
        }
      } else if (auth !== "login") return "Update safety is not verified.";
      if (audioBusy()) return "Wait for audio playback to finish.";
      return localReason() || "";
    } catch { return "Cannot verify update safety."; }
  }
  function navigationReasons() {
    const reasons = [...operations.values()].map(label => `Wait for ${label} to finish; an operation is in progress.`);
    for (const { read } of navigationReaders.values()) {
      try { const result = read(); if (result) reasons.push(...(Array.isArray(result) ? result : [result])); }
      catch { reasons.push("Current operation safety could not be verified."); }
    }
    try { if (localReason()) reasons.push("Unresolved or unsaved local recovery exists. Resolve recovery before leaving."); }
    catch { reasons.push("Local recovery safety could not be verified."); }
    return [...new Set(reasons.filter(Boolean))];
  }
  function notify() {
    const next = reason();
    if (next !== previous) { previous = next; subscribers.forEach(fn => fn()); }
    const navigation = navigationReasons().join("\n");
    if (navigation !== previousNavigation) { previousNavigation = navigation; navigationSubscribers.forEach(fn => fn()); }
  }
  function setNavigation(token, read) { navigationReaders.set(token, { read }); notify(); }
  function removeNavigation(token) { navigationReaders.delete(token); notify(); }
  function set(name, token, read) { readers.set(name, { token, read }); notify(); }
  function remove(name, token) { if (readers.get(name)?.token === token) { readers.delete(name); notify(); } }
  function begin(label) { const token = Symbol(); operations.set(token, label); notify(); return () => {
    operations.delete(token); notify();
    if (!operations.size) { idleWaiters.forEach(resolve => resolve()); idleWaiters.clear(); }
  }; }
  function whenOperationsIdle() { return operations.size ? new Promise(resolve => idleWaiters.add(resolve)) : Promise.resolve(); }
  return { reason, notify, set, remove, begin, whenOperationsIdle, navigationReasons, setNavigation, removeNavigation,
    subscribeNavigation(fn) { navigationSubscribers.add(fn); return () => navigationSubscribers.delete(fn); },
    subscribe(fn) { subscribers.add(fn); return () => subscribers.delete(fn); } };
}
