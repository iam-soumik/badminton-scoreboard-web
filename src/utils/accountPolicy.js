export const ROLE_CHOICES = [["referee"], ["viewer"], ["admin"], ["admin", "referee"]];
export function validAccountRoles(roles) {
  return Array.isArray(roles) && ROLE_CHOICES.some(choice => roles.length === choice.length && choice.every(role => roles.includes(role)));
}
// Shared per-field checks for inline presentation and the original ordered validator.
const registrationFields = ["name", "email", "password", "confirmation"];
function registrationFieldError(field, { name, email, password, confirmation }) {
  if (field === "name" && (!name.trim() || name.trim().length > 100)) return "Enter a full name (1–100 characters).";
  if (field === "email" && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254)) return "Enter a valid email address.";
  if (field === "password" && password.length < 6) return "Password must contain at least 6 characters and meet the Firebase password policy.";
  if (field === "confirmation" && password !== confirmation) return "Passwords do not match.";
  return "";
}
export function registrationFieldErrors(fields) {
  return Object.fromEntries(registrationFields.map(field => [field, registrationFieldError(field, fields)]));
}
export function validateRegistration(fields) {
  for (const field of registrationFields) {
    const reason = registrationFieldError(field, fields);
    if (reason) return reason;
  }
  return "";
}
export function accountChangeBlock({ actorUid, uid, previous, roles, disabled, devices = [], authority, audio }) {
  if (actorUid === uid) return "You cannot change your own authorization.";
  if (!validAccountRoles(roles)) return "Select a supported role combination.";
  if (previous?.deleted) return "Deleted accounts cannot be restored.";
  if (previous?.roles?.includes("admin") && disabled) return "Admin accounts cannot be disabled here.";
  if (previous?.roles?.includes("admin") && !roles.includes("admin") && !(previous.roles.includes("referee") && roles.length === 1 && roles.includes("referee"))) return "Only Admin + Referee can be changed to Referee here. Other Admin account changes require trusted provisioning.";
  const losesReferee = previous?.roles?.includes("referee") && !roles.includes("referee");
  if (previous && (disabled || losesReferee) && devices.some(d => d.userId === uid && (d.mode === "primary" || d.id === authority?.deviceId))) return "Transfer Primary authority safely before revoking this account.";
  if (disabled && devices.some(d => d.userId === uid && d.id === audio?.deviceId)) return "Clear the user's legacy audio assignment in Admin Panel > Devices before disabling access.";
  return "";
}
// Only scoring entitlement/revocation changes invalidate local scoring state.
export function scoringSessionKey(uid, roles, status, revokedAt) {
  return [uid, roles.length ? "approved" : status, roles.includes("referee") ? "referee" : "display",
    revokedAt?.seconds ?? "", revokedAt?.nanoseconds ?? ""].join(":");
}
export function onboardingStatus(data) {
  return data?.deleted === true ? "deleted" : data?.disabled === true ? "disabled" : "unapproved";
}

// Compare Firestore timestamps without rounding to milliseconds: a reassignment
// must be strictly newer than revocation, including within the same millisecond.
export function assignmentAfterRevocation(claimedAt, revokedAt) {
  if (!revokedAt) return true;
  if (!claimedAt || !Number.isFinite(claimedAt.seconds) || !Number.isFinite(revokedAt.seconds)) return false;
  return claimedAt.seconds > revokedAt.seconds || (claimedAt.seconds === revokedAt.seconds && claimedAt.nanoseconds > revokedAt.nanoseconds);
}

// A cache-only snapshot can never grant a role. A newer, acknowledged-looking
// restrictive account document may revoke previously confirmed access while
// Firestore is recovering its watch stream. Missing cache data is not proof
// of revocation (important for offline scoring).
export function acceptAccountSnapshot({ data, metadata, previous }) {
  if (metadata.hasPendingWrites) return false;
  // A delayed watch response must not undo a newer server reconciliation.
  if (data && previous?.updatedAt && (!data.updatedAt || assignmentAfterRevocation(previous.updatedAt, data.updatedAt))) return false;
  if (!metadata.fromCache) return true;
  if (!previous || !data?.updatedAt || !assignmentAfterRevocation(data.updatedAt, previous.updatedAt)) return false;
  if (data.deleted === true) return previous.deleted !== true;
  if (data.disabled === true) return previous.disabled !== true;
  if (previous.disabled === true || !Array.isArray(data.roles) || !Array.isArray(previous.roles)) return false;
  return previous.roles.some(role => !data.roles.includes(role)) && data.roles.every(role => previous.roles.includes(role));
}
