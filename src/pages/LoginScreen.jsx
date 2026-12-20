import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../firebase/auth";
import { registerAccount } from "../firebase/accountRegistration";
import "./AccountScreens.css";

export default function LoginScreen({ footer } = {}) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  useNavigationRisk("draft", () => (email || name || password || confirmation) ? "Unsaved form changes may be lost if you leave." : "");
  function change(next) { setMode(next); setPassword(""); setConfirmation(""); setShow(false); setMessage(""); }
  async function submit(e) {
    return protectUpdateOperation("authentication request", async () => {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage("");
    try {
      if (mode === "register") {
        // Partial Auth registration can be recovered in Pending Approval.
        await registerAccount(auth, { name, email, password, confirmation });
      } else if (mode === "reset") {
        try { await sendPasswordResetEmail(auth, email.trim()); }
        catch (error) { if (!["auth/user-not-found", "auth/invalid-credential"].includes(error.code)) throw error; }
        setMessage("If this email can receive a reset link, Firebase will send password reset instructions.");
      } else await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      const messages = { "auth/email-already-in-use": "Unable to register. Try signing in or resetting your password.", "auth/invalid-credential": "Sign-in failed. Check your email and password.", "auth/network-request-failed": "Connection failed. Check your network and try again.", "auth/too-many-requests": "Too many requests. Please try later.", "auth/user-disabled": "This sign-in is disabled. Contact an Admin.", "auth/invalid-email": "Enter a valid email address." };
      setMessage(messages[error.code] || (error.code ? "Authentication request failed. Please try again." : error.message));
    } finally { lock.current = false; setBusy(false); }

    });
  }
  return <main className="account-shell"><form className="account-card" onSubmit={submit}>
    <h1>{mode === "register" ? "Register account" : mode === "reset" ? "Reset password" : "Tournament Login"}</h1>
    {mode === "register" && <label>Full name<input value={name} onChange={e => setName(e.target.value)} required maxLength={100} autoComplete="name" /></label>}
    <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" maxLength={254} /></label>
    {mode !== "reset" && <><label>Password<input type={show ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required autoComplete={mode === "register" ? "new-password" : "current-password"} /></label>
      {mode === "register" && <label>Confirm password<input type={show ? "text" : "password"} value={confirmation} onChange={e => setConfirmation(e.target.value)} required autoComplete="new-password" /></label>}
      <label className="account-check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show password</label></>}
    <button disabled={busy} type="submit">{busy ? "Please wait…" : mode === "register" ? "Register" : mode === "reset" ? "Send reset instructions" : "Sign In"}</button>
    {message && <p role="status">{message}</p>}
    {mode === "login" ? <div className="account-actions"><button type="button" disabled={busy} onClick={() => change("register")}>Register</button><button type="button" disabled={busy} onClick={() => change("reset")}>Forgot Password</button></div> : <button type="button" disabled={busy} onClick={() => change("login")}>Back to Login</button>}
  {footer}</form></main>;
}
