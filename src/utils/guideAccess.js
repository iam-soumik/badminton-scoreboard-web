import { GUIDE_CONTENT, GUIDE_CATEGORIES } from "./guideContent.js";
import { canOpenScreen, resolveRoles, permissionsFor } from "./rolePolicy.js";

// Only the approved account roles from App are supplied by the provider.
// Never authorize from device.permissions, the URL, a query or search text.
export function createGuideAccess(roles, mode) {
  const confirmedRoles = resolveRoles({ roles });
  const permissions = permissionsFor(confirmedRoles);
  const knownMode = ["primary", "active", "standby", "projector"].includes(mode) ? mode : null;
  return { roles: confirmedRoles, permissions, mode: knownMode === "primary" && !permissions.referee ? null : knownMode };
}

function permits(section, access) {
  const p = access?.permissions;
  return Boolean(p?.approved && canOpenScreen("guide", p) && canOpenScreen(section.screen, p) &&
    (!section.permission || p[section.permission] === true) &&
    (!section.withoutPermission || p[section.withoutPermission] === false) &&
    (!section.modes || section.modes.includes(access.mode)));
}

export function permittedGuideSections(access) {
  return GUIDE_CONTENT.filter(section => permits(section, access));
}

export function resolveGuideSection(access, id) {
  return permittedGuideSections(access).find(section => section.id === id) || null;
}

export function searchGuide(access, query = "") {
  const terms = String(query).trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return permittedGuideSections(access).filter(section => {
    const searchable = [section.title, section.description, section.category, section.path, section.prerequisites, section.outcome,
      ...section.keywords, ...section.steps, ...(section.warnings || []), ...(section.troubleshooting || [])].filter(Boolean).join(" ").toLocaleLowerCase();
    return terms.every(term => searchable.includes(term));
  });
}

export function groupGuideSections(sections) {
  return GUIDE_CATEGORIES.map(category => ({ category, sections: sections.filter(section => section.category === category) })).filter(group => group.sections.length);
}
