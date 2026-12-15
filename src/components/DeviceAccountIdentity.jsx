// Identity is resolved only by the calling Admin Panel from approved appUsers.
export default function DeviceAccountIdentity({ identity }) {
  if (!identity) return null;
  return <div className="device-account">
    <span className="device-account-label">Registered user</span>
    <strong>{identity.identifier}</strong>
    {identity.email && identity.displayName && identity.email !== identity.displayName ? <span className="device-account-email">{identity.email}</span> :
      !identity.email && identity.confirmed ? <span className="device-account-email">Email not recorded</span> : null}
    {(identity.deleted || identity.disabled) && <span className="device-account-disabled">{identity.deleted ? "Account deleted" : "Account disabled"}</span>}
  </div>;
}
