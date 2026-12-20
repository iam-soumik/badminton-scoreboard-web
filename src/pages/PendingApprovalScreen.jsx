import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { reload, sendEmailVerification, signOut } from "firebase/auth";
import { db } from "../firebase/firebase";
import { auth } from "../firebase/auth";
import { submitRegistration } from "../firebase/userManagement";
import "./AccountScreens.css";

export default function PendingApprovalScreen({ user, approval, retry }) {
  const [request, setRequest] = useState(undefined);
  const [name, setName] = useState(user.displayName || "");
  const [verified, setVerified] = useState(user.emailVerified);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [cooldown, setCooldown] = useState(false);
  const lock = useRef(false);
  useNavigationRisk("draft", () => name !== (user.displayName || "") ? "Unsaved form changes may be lost if you leave." : "");
  const deleted = approval.status === "deleted" || request?.status === "deleted";
  const disabled = approval.status === "disabled" || approval.status === "deleted";
  useEffect(() => {
    if (disabled || approval.error) return;
    let active = true;
    const stop = onSnapshot(doc(db, "userRegistrationRequests", user.uid), { includeMetadataChanges: true }, snap => {
      if (active && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) setRequest(snap.data() || null);
    }, () => { if (active) setMessage("Registration status unavailable. Check your connection and retry."); });
    return () => { active = false; stop(); };
  }, [user.uid, disabled, approval.error]);
  async function run(action) {
    return protectUpdateOperation("account approval request", async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage("");
    try {
      if (action === "resend") { await sendEmailVerification(user); setCooldown(true); setMessage("Verification email requested. Check your inbox."); }
      else {
        await reload(user); await user.getIdToken(true); setVerified(user.emailVerified);
        if (action === "submit") { const result = await submitRegistration(db, user, name); setMessage(result === "deleted" ? "Application registration was deleted." : "Registration request received."); }
        else retry();
      }
    } catch { setMessage("The request could not be confirmed. Check your connection or verification status and retry."); }
    finally { lock.current = false; setBusy(false); }

    });
  }
  const status = deleted ? "Account deleted" : disabled ? "Account disabled" : approval.error ? "Authorization unavailable" : request?.status === "rejected" ? "Registration rejected" : request?.status === "pending" || request?.status === "approved" ? "Pending approval" : "Complete registration";
  return <main className="account-shell"><section className="account-card" aria-label="Account approval">
    <h1>{status}</h1><p>{user.email}</p><p>{deleted ? "Application access has been revoked. Your Firebase Authentication account remains separate." : disabled ? "Application access was disabled by the administrator. Your authentication account remains separate." : request?.status === "rejected" ? "Contact the tournament administrator about your request." : "Tournament administrator approval is required before access. Verify your email and submit your registration."}</p>
    {!disabled && !approval.error && request !== undefined && !request && <>{!verified ? <><p>Email verification required. Check the verification link, then check status.</p><button disabled={busy || cooldown} onClick={() => run("resend")}>Send verification email</button></> : <><label>Full name<input value={name} maxLength={100} onChange={e => setName(e.target.value)} /></label><button disabled={busy || !name.trim()} onClick={() => run("submit")}>Submit registration request</button></>}</>}
    {request?.status === "pending" && <p>Registration received. Waiting for administrator review.</p>}
    {message && <p role="status">{message}</p>}
    <button disabled={busy} onClick={() => run("check")}>Check Approval Status</button><button onClick={() => protectUpdateOperation("sign out", () => signOut(auth))}>Sign Out</button>
  </section></main>;
}
