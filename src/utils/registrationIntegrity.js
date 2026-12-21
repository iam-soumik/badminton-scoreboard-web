// Phase 10H: all registrations use the existing embedded player-name identity.
// Two orientations avoid delimiter collisions and preserve reverse-pair semantics.
export const INTEGRITY_VERSION = 1;
export const MIGRATION_REQUIRED = "Registration integrity metadata is unavailable. Ask an Admin to arrange verified tournament migration before changing teams or matches.";
export const INTEGRITY_INCONSISTENT = "Registration integrity metadata is inconsistent. Do not retry mutations; ask an Admin to verify the tournament roster and matches.";

export function assertIntegrityVersion(tournament) {
  if (tournament?.registrationIntegrityVersion !== INTEGRITY_VERSION) throw new Error(MIGRATION_REQUIRED);
}
// Rules case conversion is ASCII-only. Ensure server and browser identity
// agree; do not silently transform valid display names or legacy records.
export function ruleCompatiblePlayerName(name) {
  return name.replace(/[a-z]/g,c=>c.toUpperCase()) === name.toUpperCase();
}
export function pairEntries(team) {
  if (!Array.isArray(team?.players) || team.players.length !== 2 || team.players.some(p => typeof p !== "string" || !p.trim() || p.trim() !== p || p.length > 100)) throw new Error(INTEGRITY_INCONSISTENT);
  if (team.players.some(p=>!ruleCompatiblePlayerName(p))) throw new Error("Player name contains non-ASCII lowercase letters whose case cannot be verified by Firestore. Use the verified uppercase spelling, or ask an Admin to review an existing record.");
  const [a,b] = team.players.map(p => p.toUpperCase());
  if (a === b) throw new Error(INTEGRITY_INCONSISTENT);
  return [{a,b},{a:b,b:a}];
}
const pairKey = ({a,b}) => JSON.stringify([a,b]);
export function rosterPairs(teams) {
  const pairs = teams.flatMap(pairEntries);
  if (new Set(pairs.map(pairKey)).size !== pairs.length) throw new Error("Duplicate player-pair registration in stored roster. Resolve the reported conflict before migration or registration.");
  return pairs;
}
export function checkedRoster(tournament, teams, guard) {
  assertIntegrityVersion(tournament);
  const pairs = rosterPairs(teams);
  if (teams.length > Number(tournament.teamCount) || (guard ? !Number.isInteger(guard.revision) || guard.revision < 1 || guard.count !== teams.length ||
    !Array.isArray(guard.pairs) || guard.pairs.length !== pairs.length ||
    new Set(guard.pairs.map(pairKey)).size !== pairs.length || !pairs.every(p => guard.pairs.some(q => pairKey(p) === pairKey(q))) : teams.length !== 0)) throw new Error(INTEGRITY_INCONSISTENT);
  return pairs;
}
export function registrationStep(guard, teams, action, teamId, payload) {
  const updated = teams.filter(t => t.id !== teamId);
  if (action !== "delete") updated.push({ ...payload, id:teamId });
  return { revision:(guard?.revision || 0)+1, action, teamId, count:updated.length, pairs:rosterPairs(updated) };
}
export function participantReferences(matches) {
  const map = new Map();
  for (const m of matches) {
    if (typeof m.id !== "string" || !m.id || typeof m.teamAId !== "string" || !m.teamAId || typeof m.teamBId !== "string" || !m.teamBId || m.teamAId === m.teamBId) throw new Error(INTEGRITY_INCONSISTENT);
    for (const teamId of [m.teamAId,m.teamBId]) {
      if (!map.has(teamId)) map.set(teamId, new Set());
      if (map.get(teamId).has(m.id)) throw new Error(INTEGRITY_INCONSISTENT);
      map.get(teamId).add(m.id);
    }
  }
  return Object.fromEntries([...map].map(([id, refs]) => [id,[...refs].sort()]));
}
export function verifyReferences(matches, guard) {
  const refs = participantReferences(matches);
  const actual = guard?.references;
  const keys = Object.keys(refs);
  if (guard ? !Number.isInteger(guard.revision) || guard.revision < 1 || !actual || typeof actual !== "object" || Array.isArray(actual) || Object.keys(actual).length !== keys.length ||
    keys.some(id => !Object.hasOwn(actual,id) || !Array.isArray(actual[id]) || JSON.stringify([...actual[id]].sort()) !== JSON.stringify(refs[id])) : keys.length !== 0) throw new Error(INTEGRITY_INCONSISTENT);
  return refs;
}
export function matchIntegrityStep(guard, matches, action, matchId, expected) {
  verifyReferences(matches,guard);
  const next = matches.filter(m=>m.id!==matchId);
  if(action!=="delete") next.push({...expected,id:matchId});
  return {revision:(guard?.revision||0)+1,matchId,action,references:participantReferences(next)};
}
