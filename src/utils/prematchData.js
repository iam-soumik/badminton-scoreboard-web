import { getStartingRoundIssue, getSelectableMatches, getTournamentMatchRound } from "./utility.js";
import { tournamentDataReady } from "./tournamentDataCache.js";

const validTeam = team => Boolean(team && typeof team.teamName === "string" && Array.isArray(team.players) && team.players.length === 2 && team.players.every(name => typeof name === "string" && name.trim()));

export function getConfirmedPrematchOptions(data, tournament) {
  if (!tournament?._serverVerified || !tournamentDataReady(data) || getStartingRoundIssue(tournament)) return [];
  const teams = data.teams.records.filter(validTeam);
  return getSelectableMatches(data.matches.records, data.results.records, teams, tournament.firstRound, true);
}

export function getPrematchPayload(data, tournament, matchId) {
  const match = getConfirmedPrematchOptions(data, tournament).find(item => item.id === matchId);
  if (!match) return null;
  const a = data.teams.records.find(team => team.id === match.teamAId);
  const b = data.teams.records.find(team => team.id === match.teamBId);
  return { matchId, tournamentMatchId: matchId, matchLabel: match.label, round: getTournamentMatchRound(match), teamAId: a.id, teamBId: b.id, teamA: { name: a.teamName, players: [...a.players] }, teamB: { name: b.teamName, players: [...b.players] }, gameFormat: [15, 21].includes(match.gameFormat) ? match.gameFormat : tournament.gameFormat === 21 ? 21 : 15 };
}

export function isPreparedMatchEligible(data, tournament, game) {
  const expected = getPrematchPayload(data, tournament, game.prematch?.matchId);
  if (!expected) return false;
  if (expected.round !== game.prematch.round || expected.matchLabel !== game.prematch.matchLabel) return false;
  // Team-side and player-position swaps do not invalidate preparation. A
  // changed participant or roster does: require explicit reselection.
  return ["teamA", "teamB"].every(side => {
    const id = game.prematch[`${side}Id`];
    const key = expected.teamAId === id ? "teamA" : expected.teamBId === id ? "teamB" : null;
    return key && game.teamInfo[side] === expected[key].name && JSON.stringify(game.players[side].map(p => p.name).sort()) === JSON.stringify([...expected[key].players].sort());
  }) && game.prematch.teamAId !== game.prematch.teamBId;
}
