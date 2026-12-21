import { ruleCompatiblePlayerName } from "./registrationIntegrity.js";
import { getStartingRoundIssue, SUPPORTED_TEAM_COUNTS } from "./utility.js";

const normalize = name => String(name ?? "").trim().toUpperCase();
export const AGE_GROUPS = Object.freeze(["Open", "Under 18", "Under 21", "35+"]);
export function registrationTournamentBlock(tournament) {
  if (!tournament || !SUPPORTED_TEAM_COUNTS.includes(Number(tournament.teamCount))) return "A valid active tournament with a supported team capacity is required. Ask an Admin to review Tournament Management.";
  return getStartingRoundIssue(tournament);
}
// Lazy ordered checks preserve the original submission short-circuit; the form
// may consume all field issues for touched fields without changing the policy.
function* registrationFieldIssues(input, teams, editingId) {
  const p1 = String(input.player1 ?? "").trim(), p2 = String(input.player2 ?? "").trim();
  for (const [field, name] of [["player1", p1], ["player2", p2]]) {
    if (!name || name.length > 100) yield { field, text: "Enter both player names (1–100 characters each)." };
  }
  for (const [field, name] of [["player1", p1], ["player2", p2]]) {
    if (name && !ruleCompatiblePlayerName(name)) yield { field, text: "Use the uppercase spelling of non-ASCII letters in player names; Firestore cannot verify their lowercase equivalents." };
  }
  if (p1 && p2 && normalize(p1) === normalize(p2)) yield { field: "player2", text: "Enter two different players." };
  const teamName = String(input.teamName ?? "").trim() || `Team ${p1} & ${p2}`;
  const address = String(input.address ?? "").trim();
  const text = "Enter a valid team name, age group and address (maximum 250 characters).";
  if (teamName.length > 250) yield { field: "teamName", text };
  if (!AGE_GROUPS.includes(input.ageGroup)) yield { field: "ageGroup", text };
  if (address.length > 250) yield { field: "address", text };
  if (p1 && p2 && teams.some(t => t.id !== editingId && ((normalize(t.players?.[0]) === normalize(p1) && normalize(t.players?.[1]) === normalize(p2)) || (normalize(t.players?.[0]) === normalize(p2) && normalize(t.players?.[1]) === normalize(p1))))) yield { field: "player2", text: "This team is already registered (including reversed player order)." };
}
export function teamRegistrationFieldIssues(input, teams, editingId = null) {
  const seen = new Set();
  return [...registrationFieldIssues(input, teams, editingId)].filter(issue => !seen.has(issue.field) && seen.add(issue.field));
}
export function prepareTeamRegistration(input, teams, tournament, editingId = null) {
  const block = registrationTournamentBlock(tournament);
  if (block) throw new Error(block);
  const issue = registrationFieldIssues(input, teams, editingId).next().value;
  if (issue) throw new Error(issue.text);
  const p1 = String(input.player1 ?? "").trim(), p2 = String(input.player2 ?? "").trim();
  const teamName = String(input.teamName ?? "").trim() || `Team ${p1} & ${p2}`;
  const address = String(input.address ?? "").trim();
  if (!editingId && teams.length >= Number(tournament.teamCount)) throw new Error(`Tournament capacity reached (${tournament.teamCount} teams). Ask an Admin to review the registered teams.`);
  return { teamName, players: [p1, p2], ageGroup: input.ageGroup, address };
}
export function teamMutationBlock(id, matches, results, live) {
  const uses = record => record?.teamAId === id || record?.teamBId === id || record?.winnerTeamId === id;
  if (uses(live?.gameState?.prematch)) return "This team is loaded on the scoreboard. Finish and clear the match before making corrections.";
  if (matches.some(uses) || results.some(uses)) return "This team is associated with a scheduled or completed match and cannot be edited or deleted.";
  return "";
}
export function operationErrorMessage(error, action = "complete the operation") {
  if (error?.code === "permission-denied") return "The server rejected this operation. Verify your current permissions and tournament state, refresh the data, and try again.";
  if (error?.code === "unauthenticated") return "Your sign-in could not be verified. Sign in again before retrying.";
  if (["unavailable", "deadline-exceeded", "cancelled", "network-request-failed"].includes(error?.code)) return "Server confirmation is unavailable. Check your connection and refresh before retrying.";
  if (error?.code === "resource-exhausted") return "Server capacity or quota is unavailable. Preserve your work and contact an Admin; do not repeatedly retry.";
  if (error?.code === "aborted") return "The data changed during this operation. Refresh and retry.";
  if (error?.code) return `Unable to ${action}. Refresh and try again; contact an Admin if it persists.`;
  return error?.message || `Unable to ${action}. Refresh and try again.`;
}
