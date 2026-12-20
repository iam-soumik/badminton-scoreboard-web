const clean = value => typeof value === "string" ? value.trim() : "";

// App supplies the current approved account's effective permissions, not the
// target device's permissions. The existing Firestore Admin rule is authoritative.
export function adminAccountDirectoryUid(device, uid) {
  return uid && device?.userId === uid && Array.isArray(device.permissions) && device.permissions.includes("admin") ? uid : null;
}

const shortUid = uid => uid.length > 12 ? `${uid.slice(0, 6)}...${uid.slice(-4)}` : uid;

export function resolveDeviceAccount(device, accountsByUid) {
  const uid = typeof device?.userId === "string" ? device.userId : "";
  const account = uid ? accountsByUid?.get(uid) : undefined;
  const displayName = clean(account?.displayName);
  const email = clean(account?.email);
  const fallback = !uid ? "Account UID not recorded" : `${account ? "Legacy account" : accountsByUid ? "Account not found" : "Account unverified"} (${shortUid(uid)})`;
  return {
    identifier: displayName || email || fallback,
    displayName, email,
    roles: Array.isArray(account?.roles) ? account.roles : null,
    disabled: account?.disabled === true,
    ...(account?.deleted === true ? { deleted: true } : {}),
    confirmed: Boolean(account),
  };
}

export function matchesDeviceSearch(device, identity, search) {
  const fields = [device.nickName, device.systemName, device.deviceModel, device.deviceModelName, device.id, device.userId, identity?.displayName, identity?.email];
  return fields.map(clean).join(" ").toLowerCase().includes(clean(search).toLowerCase());
}
