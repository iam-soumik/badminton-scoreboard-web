import { APPROVED_ROLES } from "./rolePolicy.js";

const clean = value => typeof value === "string" ? value.trim() : "";

export function resolveUserProfile({ user, accountDisplayName, roles, permissions, device }) {
  const email = clean(user?.email);
  const name = clean(accountDisplayName) || clean(user?.displayName);
  const accountRoles = Array.isArray(roles) ? APPROVED_ROLES.filter(role => roles.includes(role)) :
    APPROVED_ROLES.filter(role => role === "viewer" ? permissions?.approved && !permissions.history : permissions?.[role]);
  const mode = ["primary", "active", "standby", "projector"].includes(device?.mode) ? device.mode : null;
  return { name: name || email || "Signed-in user", initials: name ? name.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase() : "", roles: accountRoles, mode };
}

export function confirmProfileSignOut(confirm, signOut) {
  if (confirm("Sign out? Local recovery records remain on this device.")) return signOut();
}
