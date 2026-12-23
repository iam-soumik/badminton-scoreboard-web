import { getStartingRound, normalizeRound } from "./utility.js";
import { getTournamentSwitchBlockReason } from "./tournamentSwitchValidation.js";

export function newTournamentBracket(input = {}) {
  const teamCount = Number(input.teamCount ?? 8);
  const firstRound = getStartingRound(teamCount);
  if (!firstRound) throw new Error("Select a supported tournament size (2, 4, 8, 16 or 32 teams).");
  return { teamCount, firstRound, gameFormat: Number(input.gameFormat) === 21 ? 21 : 15 };
}

export async function createTournamentConfiguration({ transaction, ref, integrityRef, input, timestamp }) {
  const data = {
    name: input.name?.trim() || "Untitled Tournament", edition: input.edition?.trim() || "", venue: input.venue?.trim() || "", date: input.date || "",
    ...newTournamentBracket(input), configurationSafetyVersion: 1, registrationIntegrityVersion: 1, status: input.status || "draft", createdAt: input.createdAt || timestamp, updatedAt: timestamp,
  };
  if ((await transaction.get(ref)).exists()) throw new Error("Tournament identity already exists. Choose a new tournament.");
  transaction.set(ref, data);
  transaction.set(integrityRef, {version:1});
  return data;
}

// Never silently fix a legacy configuration merely because its name or venue
// was edited. A change of size or an explicitly requested repair derives the
// round from the authoritative mapping, not from form-provided round text.
export function planTournamentConfigurationEdit(current, input, repairStartingRound = false) {
  const teamCount = Number(input.teamCount ?? current.teamCount);
  const sizeChanged = input.teamCount != null && teamCount !== Number(current.teamCount);
  const gameFormat = Number(input.gameFormat ?? current.gameFormat);
  if ((sizeChanged || repairStartingRound) && !getStartingRound(teamCount)) throw new Error("Select a supported tournament size.");
  if (input.gameFormat != null && ![15, 21].includes(gameFormat)) throw new Error("Select a supported game format.");
  const firstRound = sizeChanged || repairStartingRound ? getStartingRound(teamCount) : current.firstRound;
  const roundChanged = normalizeRound(firstRound) !== normalizeRound(current.firstRound);
  const shapeChanged = sizeChanged || roundChanged;
  const formatChanged = input.gameFormat != null && gameFormat !== Number(current.gameFormat);
  const patch = Object.fromEntries(["name", "edition", "venue", "date", "status"].filter(key => Object.hasOwn(input, key)).map(key => [key, input[key]]));
  if (sizeChanged) patch.teamCount = teamCount;
  if (roundChanged) patch.firstRound = firstRound;
  if (formatChanged) patch.gameFormat = gameFormat;
  return { patch, shapeChanged, formatChanged, teamCount, sizeChanged };
}

// All configuration writes go through the current document transaction. For
// structural changes, serialize against the same guard read by match creation,
// and the live document read/written by authority/scoring. A tournament with
// existing (or previously mutated) bracket records is never reinterpreted.
export async function editTournamentConfiguration({ transaction, refs, input, repairStartingRound, assertLocalSafe, readBracketEvidence, readTeamCount, timestamp, verifyPrimary, tournamentId }) {
  const snapshot = await transaction.get(refs.tournament);
  if (!snapshot.exists()) throw new Error("Tournament no longer exists.");
  const current = snapshot.data();
  const plan = planTournamentConfigurationEdit(current, input, repairStartingRound);
  if (plan.shapeChanged || plan.formatChanged) {
    if (!assertLocalSafe) throw new Error("Configuration changes require a verified local recovery check.");
    await assertLocalSafe();
    const live = await transaction.get(refs.live);
    const liveData = live.data() || {};
    const primary = verifyPrimary && liveData.authority?.deviceId ? await verifyPrimary(transaction,liveData.authority.deviceId) : null;
    const block = getTournamentSwitchBlockReason({ liveData, primary, verifyPrimary: Boolean(verifyPrimary), tournamentId: tournamentId || liveData.tournamentId });
    const game = liveData.gameState;
    if (block) throw new Error(`Configuration changes are blocked: ${block}`);
    if ((game?.matchStatus && game.matchStatus !== "idle") || game?.prematch?.matchId || game?.prematch?.tournamentMatchId) throw new Error("Configuration changes are blocked while a match is loaded. Finish and clear the match first.");
    if (liveData.audioAssignment?.deviceId) throw new Error("Configuration changes are blocked by a legacy audio assignment. Safely activate this tournament if needed and clear the legacy assignment in Admin Panel > Devices. Local audio preferences do not block configuration.");
    const guard = await transaction.get(refs.guard);
    const finalSlot = await transaction.get(refs.finalSlot);
    if (guard.exists() || finalSlot.exists() || await readBracketEvidence()) throw new Error("Cannot change structural configuration after bracket activity. Preserve this tournament and create a new correctly configured tournament instead.");
    if (current.configurationSafetyVersion !== 1) throw new Error("Structural history cannot be verified by the server for this legacy tournament. Metadata may still be edited; create a new correctly configured tournament or arrange trusted migration.");
    if (plan.sizeChanged) {
      const registration = refs.registrationGuard ? await transaction.get(refs.registrationGuard) : null;
      if (await readTeamCount(plan.teamCount) > plan.teamCount) throw new Error("The new size is smaller than the existing registered team count. Existing teams have not been changed.");
      if (plan.teamCount < Number(current.teamCount) && registration?.exists()) throw new Error("Cannot reduce capacity after registration activity because the rules cannot verify the complete roster count. Increase capacity or create a new tournament.");
    }
  }
  transaction.set(refs.tournament, { ...plan.patch, updatedAt: timestamp }, { merge: true });
  return plan;
}
