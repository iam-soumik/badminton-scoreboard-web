import Message, { feedback, fieldAttributes, pristineValidation, validationEvent, visibleFieldError } from "../components/Message.js";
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
  const [validation, setValidation] = useState(pristineValidation);
  const nameError = visibleFieldError(validation, "name", !name.trim() || name.trim().length > 100 ? "Enter a full name (1–100 characters)." : "");
  const lock = useRef(false);
  useNavigationRisk("draft", () => name !== (user.displayName || "") ? "Unsaved form changes may be lost if you leave." : "");
  const deleted = approval.status === "deleted" || request?.status === "deleted";
  const disabled = approval.status === "disabled" || approval.status === "deleted";
  useEffect(() => {
    if (disabled || approval.error) return;
    let active = true;
    const stop = onSnapshot(doc(db, "userRegistrationRequests", user.uid), { includeMetadataChanges: true }, snap => {
      if (active && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) { setRequest(snap.data() || null); setMessage(current => current?.target == null && current?.severity === "error" ? "" : current); }
    }, () => { if (active) setMessage(feedback("Registration status unavailable. Check your connection and retry.")); });
    return () => { active = false; stop(); };
  }, [user.uid, disabled, approval.error]);
  async function run(action) {
    return protectUpdateOperation("account approval request", async () => {
    if (lock.current) return;
    if (action === "submit") { setValidation(current => validationEvent(current, "submit")); if (!name.trim()) return; }
    lock.current = true; setBusy(true); setMessage("");
    try {
      if (action === "resend") { await sendEmailVerification(user); setCooldown(true); setMessage(feedback("Verification email requested. Check your inbox.", "success", "resend")); }
      else {
        await reload(user); await user.getIdToken(true); setVerified(user.emailVerified);
        if (action === "submit") { const result = await submitRegistration(db, user, name); setValidation(pristineValidation()); setMessage(feedback(result === "deleted" ? "Application registration was deleted." : "Registration request received.", result === "deleted" ? "error" : "success", "submit")); }
        else retry();
      }
    } catch { setMessage(feedback("The request could not be confirmed. Check your connection or verification status and retry.", "error", action)); }
    finally { lock.current = false; setBusy(false); }

    });
  }
  const status = deleted ? "Account deleted" : disabled ? "Account disabled" : approval.error ? "Authorization unavailable" : request?.status === "rejected" ? "Registration rejected" : request?.status === "pending" || request?.status === "approved" ? "Pending approval" : "Complete registration";
  return <main className="account-shell"><section className="account-card" aria-label="Account approval">
    <h1 role={disabled || deleted || approval.error || request?.status === "rejected" ? "alert" : undefined} className={disabled || deleted || approval.error || request?.status === "rejected" ? "ui-message--error" : ""}>{status}</h1><p>{user.email}</p><p>{deleted ? "Application access has been revoked. Your Firebase Authentication account remains separate." : disabled ? "Application access was disabled by the administrator. Your authentication account remains separate." : request?.status === "rejected" ? "Contact the tournament administrator about your request." : "Tournament administrator approval is required before access. Verify your email and submit your registration."}</p>
    {!disabled && !approval.error && request !== undefined && !request && <>{!verified ? <><p>Email verification required. Check the verification link, then check status.</p><button disabled={busy || cooldown} onClick={() => run("resend")}>Send verification email</button>{message?.target === "resend" && <Message severity={message.severity}>{message.text}</Message>}</> : <><label>Full name<input aria-label="Full name" {...fieldAttributes("approval-name-error", Boolean(nameError))} value={name} maxLength={100} onBlur={() => setValidation(current => validationEvent(current, "blur", "name"))} onChange={e => { setName(e.target.value); setValidation(current => validationEvent(current, "change", "name")); setMessage(""); }} />{nameError && <Message id="approval-name-error" className="ui-message-field">{nameError}</Message>}</label><button aria-describedby={nameError ? "approval-name-error" : undefined} disabled={busy || !name.trim()} onClick={() => run("submit")}>Submit registration request</button>{message?.target === "submit" && <Message severity={message.severity}>{message.text}</Message>}</>}</>}
    {request?.status === "pending" && <Message severity="info">Registration received. Waiting for administrator review.</Message>}
    {message && !["resend", "submit", "check", "signout"].includes(message.target) && <Message severity={message.severity}>{message.text}</Message>}
    <button disabled={busy} onClick={() => run("check")}>Check Approval Status</button>{message?.target === "check" && <Message severity={message.severity}>{message.text}</Message>}<button disabled={busy} onClick={() => { setMessage(""); void protectUpdateOperation("sign out", () => signOut(auth)).catch(() => setMessage(feedback("Sign out failed. Check your connection and retry; local recovery records are preserved.", "error", "signout"))); }}>Sign Out</button>{message?.target === "signout" && <Message>{message.text}</Message>}
  </section></main>;
}
