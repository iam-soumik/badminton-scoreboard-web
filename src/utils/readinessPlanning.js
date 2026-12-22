export const CHECKLIST = Object.freeze([
  ["primary-charge", "Primary phone charged"], ["standby-charge", "Standby device charged and accessible"], ["admin-laptop", "Admin laptop ready"], ["projector", "Projector connected and display verified"], ["power", "Stable power supply"], ["internet", "Internet connection available"], ["hotspot", "Backup mobile hotspot available"], ["speaker", "Bluetooth speaker paired"], ["audio", "Intended audio output tested; other devices muted"], ["handover", "Primary handover rehearsed"], ["offline", "Offline scoring rehearsed"], ["pull", "Mandatory Pull rehearsed"], ["result", "Match result synchronization verified"], ["tournament", "Correct tournament selected on all devices"], ["build", "All operational devices running an approved application build"], ["manual-score", "Manual scorekeeping backup available"],
]);
const validScope = s => [s?.projectId, s?.uid, s?.tournamentId, s?.build].every(v => typeof v === "string" && v.length > 0);
export function checklistKey(scope) { return validScope(scope) ? `tournamentReadiness:v1:${JSON.stringify([scope.projectId, scope.uid, scope.tournamentId, scope.build])}` : null; }
export function loadChecklist(storage, scope) {
  const key = checklistKey(scope);
  if (!key) return {};
  try {
    const data = JSON.parse(storage.getItem(key) || "{}");
    return Object.fromEntries(CHECKLIST.filter(([id]) => data?.[id] === true).map(([id]) => [id, true]));
  } catch { return {}; }
}
export function saveChecklist(storage, scope, data) {
  const key = checklistKey(scope);
  if (!key) return false;
  try { storage.setItem(key, JSON.stringify(Object.fromEntries(CHECKLIST.filter(([id]) => data[id] === true).map(([id]) => [id, true])))); return true; }
  catch { return false; }
}
export const QUOTA_LIMITS = Object.freeze({ reads: 50000, writes: 20000, deletes: 20000 });
export const QUOTA_ESTIMATES = Object.freeze([
  { label: "Outdoor normal", teams: 16, matches: 15, reads: 21896 },
  { label: "Outdoor maximum", teams: 16, matches: 15, reads: 41168 },
  { label: "Semi-indoor normal", teams: 8, matches: 7, reads: 12162 },
  { label: "Semi-indoor maximum", teams: 8, matches: 7, reads: 21068 },
]);
