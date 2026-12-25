import Message from "../components/Message.js";
import { PrimaryHandoverNotice } from "../components/PrimaryHandoverGuidance.js";
import { deviceDisplayName, deviceLabels } from "../utils/deviceModel.js";
import { useRef, useState } from "react";
import { sendPasswordResetEmail, signOut } from "firebase/auth";
import { requestPasswordReset, verifiedResetAddress } from "../utils/passwordReset.js";
import { auth } from "../firebase/auth";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import { canOpenScreen } from "../utils/rolePolicy";
import { resolveUserProfile, confirmProfileSignOut } from "../utils/userProfile";
import UiIcon from "../components/UiIcon";
import { protectUpdateOperation, updateGate } from "../utils/useUpdateGate";
const entries = [
  ["tournaments", "Tournament Management", "tournament", "trophy"], ["teams", "Player & Team Registration", "teams", "users"],
  ["create-match", "Create Match", "match", "calendar"], ["scoreboard", "Scoreboard", "primary", "scoreboard"],
  ["admin", "Admin Panel", "admin", "shield"], ["projector", "Projector Display", "projector", "monitor"],
  ["results", "Match Results", "results", "chart"], ["match-history", "Match History", "history", "history"],
  ["local-recovery", "Local Recovery", "recovery", "archive"],
  ["guide", "How to Use", "guide", "book"],
];
export default function MainMenu({ navigate, device, permissions, user, roles, accountDisplayName, footer, onRetire, retireMessage, retirementReady, tabGranted }) {
  const [signOutError,setSignOutError]=useState("");
  const [signOutBusy,setSignOutBusy]=useState(false);
  const signOutLock=useRef(false);
  const resetLock = useRef(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState(null);
  const address = verifiedResetAddress(user, auth.currentUser, permissions);
  async function resetPassword() {
    if (!address || resetLock.current || signOutLock.current) return;
    resetLock.current = true;
    setResetMessage(null);
    try {
      if (!window.confirm(`Send password reset instructions to ${address}? Changing your password may require signing in again. Finish any active match and sync first.`)) return;
      if (address !== verifiedResetAddress(user, auth.currentUser, permissions)) {
        setResetMessage({ severity: "error", text: "Account changed. Check your signed-in account and retry." });
        return;
      }
      setResetBusy(true);
      const result = await protectUpdateOperation("password reset request", () =>
        requestPasswordReset(auth, address, sendPasswordResetEmail));
      setResetMessage(result);
    } finally {
      resetLock.current = false;
      setResetBusy(false);
    }
  }
  async function leave() {
    if (signOutLock.current || resetLock.current) return;
    signOutLock.current=true; setSignOutBusy(true); setSignOutError("");
    try { await confirmProfileSignOut(message => window.confirm([message,...updateGate.navigationReasons()].join("\n\n")), () => protectUpdateOperation("sign out", () => signOut(auth))); }
    catch { setSignOutError("Sign out failed. Check your connection and retry; local recovery records are preserved."); }
    finally { signOutLock.current=false; setSignOutBusy(false); }
  }
  const labels = deviceLabels(device);
  const profile = resolveUserProfile({ user, accountDisplayName, roles, permissions, device });
  return <main className="menu-container"><div className="menu-card">
    <ActiveTournamentBanner compact />
    <section className="menu-profile" aria-label="Signed-in account">
      <div className="profile-identity"><span className="profile-avatar" aria-hidden="true">{profile.initials || <UiIcon name="user" />}</span><strong className="profile-name">{profile.name}</strong></div>
      <div className="profile-facts"><div><span className="profile-label">Account role</span><div className="profile-roles">{profile.roles.map(role => <span key={role} className="role-badge">{role}</span>)}</div></div>
        <div><span className="profile-label">Device mode</span><span className={"mode-badge " + (profile.mode || "")}>{profile.mode || "Unknown"}</span></div>{device?.deviceModel && <div className="profile-device-model"><span className="profile-label">Device</span><span>{deviceDisplayName(device)}</span>{labels.system && <small>{labels.system}</small>}{labels.raw && <small>Model: {labels.raw}</small>}</div>}</div>
      <button type="button" className="profile-signout" disabled={signOutBusy || resetBusy} onClick={leave}><UiIcon name="logout" />Sign out</button>
      {permissions.approved && user?.uid && <>
        <button type="button" className="profile-signout profile-reset" disabled={!address || resetBusy || signOutBusy} onClick={resetPassword}>
          {resetBusy ? "Requesting email…" : "Reset Password"}
        </button>
        {!address && <small>A verified account email is required. You can also use Forgot Password at login.</small>}
        {resetMessage && <Message severity={resetMessage.severity}>{resetMessage.text}</Message>}
      </>}
    {signOutError && <p role="alert">{signOutError}</p>}</section>
    {permissions.referee && <PrimaryHandoverNotice device={device} tabGranted={tabGranted} navigate={navigate} />}
    <h1 className="menu-title">Tournament menu</h1>
    <div className="menu-buttons">{entries.filter(([screen]) => canOpenScreen(screen, permissions)).map(([screen, label, style, icon]) =>
      <button type="button" key={screen} className={"menu-btn " + style} onClick={() => navigate(screen)}><UiIcon name={icon} />{label}</button>)}</div>
    <p className="menu-audio-note">Audio defaults OFF. Use Audio ON/OFF on Scoreboard or Projector Display to enable the intended speaker.</p>
    {onRetire && <section className="menu-profile" aria-label="Device retirement">
      <button className="menu-btn history" disabled={!retirementReady} onClick={onRetire}>Retire this device</button>
      <small className={retirementReady ? "" : "ui-message--error"}>{retirementReady ? "Permanently close this registration after verifying local recovery. Use only when retiring this browser." : "Set this device to Standby, reconnect, and close other scoring tabs before retirement."}</small>
      {retireMessage && <Message severity={retireMessage.severity || "error"}>{retireMessage.text || retireMessage}</Message>}
    </section>}
    {footer}
  </div></main>;
}
