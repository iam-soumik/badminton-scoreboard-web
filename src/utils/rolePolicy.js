export const APPROVED_ROLES = ["admin", "referee", "viewer"];
export function resolveRoles(data) {
  if (!Array.isArray(data?.roles) || data.disabled === true || data.deleted === true || data.roles.some(role => !APPROVED_ROLES.includes(role))) return [];
  return APPROVED_ROLES.filter(role => data.roles.includes(role));
}
export function permissionsFor(roles) {
  const admin = roles.includes("admin"), referee = roles.includes("referee");
  return { admin, referee, history: admin || referee, approved: roles.length > 0 };
}
export function canOpenScreen(screen, permissions) {
  if (!permissions.approved) return false;
  if (["admin", "tournaments", "tournament-setup"].includes(screen)) return permissions.admin;
  if (screen === "teams") return permissions.admin || permissions.referee;
  if (["match-history", "create-match"].includes(screen)) return permissions.history;
  if (screen === "local-recovery") return permissions.referee;
  return ["menu", "scoreboard", "projector", "results", "guide"].includes(screen);
}
