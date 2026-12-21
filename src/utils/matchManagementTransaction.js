import { assertIntegrityVersion, MIGRATION_REQUIRED, verifyReferences, matchIntegrityStep } from "./registrationIntegrity.js";
import { getStartingRoundIssue, getSuper32PriorWinners, getFinalConflict, getMatchLabels, getFinalParticipants, getTournamentMatchRound, getTournamentMatchSequence, isMatchCompleted, normalizeRound } from "./utility.js";

// Every supported match-management mutation serializes on the tournament-local
// guard. Read it BEFORE the server scan so a concurrent mutation forces retry.
// The guard is not the match ID; legacy and newly generated random IDs survive.
export async function mutateTournamentMatch({ transaction, refs, readMatches, readResults, readTeams, activeTournamentId, input, operation, matchId, timestamp }) {
  const active = await transaction.get(refs.active);
  if (active.data()?.tournamentId !== activeTournamentId) throw new Error("The active tournament changed. Reload Match Creator.");
  const guard = await transaction.get(refs.guard);
  const tournament = await transaction.get(refs.tournament);
  if (!tournament.exists()) throw new Error("Tournament no longer exists.");
  assertIntegrityVersion(tournament.data());
  if ((await transaction.get(refs.integrity)).data()?.version !== 1) throw new Error(MIGRATION_REQUIRED);
  const configIssue = getStartingRoundIssue(tournament.data());
  if (configIssue) throw new Error(configIssue);
  const [matches, results] = await Promise.all([readMatches(), readResults()]);
  verifyReferences(matches, guard.data());
  const existing = matches.find(m => m.id === matchId);
  if (operation === "create" && existing) throw new Error("Match identity already exists.");
  if (!["create", "update", "delete"].includes(operation)) throw new Error("Invalid match operation.");
  if (operation !== "create") {
    if (!existing) throw new Error("Match no longer exists.");
    const result = await transaction.get(refs.result);
    const live = await transaction.get(refs.live);
    const game = live.data()?.gameState;
    const selectedId = game?.prematch?.tournamentMatchId || game?.prematch?.matchId;
    if (result.exists() || isMatchCompleted(existing, results)) throw new Error("Cannot change a match with a recorded result or automatic advancement.");
    if (selectedId === matchId) throw new Error("Cannot change a match currently loaded on the scoreboard.");
  }
  const isFinal = operation === "create" ? normalizeRound(input.round) === "F" : getTournamentMatchRound(existing) === "F";
  const slot = isFinal && refs.finalSlot ? await transaction.get(refs.finalSlot) : null;
  if (slot?.exists() && slot.data().matchId !== matchId) throw new Error("A Final is already reserved for this tournament.");
  if (operation === "create" && slot?.exists()) throw new Error("A Final is already reserved for this tournament.");
  let expected = null;
  if (operation === "delete") {
    transaction.delete(refs.match);
  } else {
    const round = normalizeRound(input.round);
    if (normalizeRound(tournament.data().firstRound) === "SUPER32" && round !== "SUPER32") {
      let winners = getSuper32PriorWinners(round, matches, results);
      if (!winners && results.some(r => !r.winnerTeamId && (r.winnerTeamName || r.winner))) winners = getSuper32PriorWinners(round, matches, results, await readTeams());
      if (!winners) throw new Error("Complete every previous-round match or recorded bye before progressing.");
      if (round !== "F" && (!winners.includes(input.teamAId) || !winners.includes(input.teamBId))) throw new Error("Select confirmed previous-round winners.");
    }
    if (existing && getTournamentMatchRound(existing) !== round) throw new Error("The round of an existing match cannot be changed.");
    const label = round === "F" ? "Final" : input.label;
    if (!getMatchLabels(round).includes(label) && !existing) throw new Error("Select a valid match number.");
    const others = matches.filter(m => m.id !== matchId);
    if (round === "F") {
      const conflict = getFinalConflict(matches);
      if (conflict) throw new Error(conflict);
      if (others.some(m => getTournamentMatchRound(m) === "F")) throw new Error("A Final already exists in this tournament.");
      if (results.some(r => getTournamentMatchRound(r) === "F")) throw new Error("A permanent Final result already exists in this tournament.");
      if (normalizeRound(tournament.data().firstRound) !== "F") {
        const slots = getFinalParticipants(matches, results, await readTeams());
        if (!slots.ready) throw new Error("Both Semi Final winners must be confirmed before creating or editing the Final.");
        input = { ...input, teamAId: slots.teamA.id, teamBId: slots.teamB.id };
      }
    } else if (others.some(m => getTournamentMatchRound(m) === round && getTournamentMatchSequence(m) === getTournamentMatchSequence({ label }))) {
      throw new Error("Match label already exists for this round.");
    }
    if (!input.teamAId || !input.teamBId || input.teamAId === input.teamBId) throw new Error("Select two different teams.");
    if (others.some(m => getTournamentMatchRound(m) === round && [m.teamAId, m.teamBId].some(id => id === input.teamAId || id === input.teamBId))) throw new Error("Team already used in this round.");
    const data = { round, label: existing?.label || label, teamAId: input.teamAId, teamBId: input.teamBId, gameFormat: input.gameFormat === 21 ? 21 : 15 };
    expected = data;
    if (existing && Object.entries(data).every(([key,value]) => existing[key] === value)) return { id:matchId, expected, unchanged:true };
    if (existing) transaction.update(refs.match, data);
    else transaction.set(refs.match, { ...data, createdAt: timestamp });
  }
  if (isFinal && refs.finalSlot) {
    if (operation === "create") transaction.set(refs.finalSlot, { matchId });
    if (operation === "delete") transaction.delete(refs.finalSlot);
  }
  transaction.set(refs.guard, matchIntegrityStep(guard.data(), matches, operation, matchId, expected));
  return { id: matchId, expected };
}
