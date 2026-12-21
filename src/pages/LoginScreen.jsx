import Message, { feedback, fieldAttributes, focusField } from "../components/Message.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../firebase/auth";
import { validateRegistration } from "../utils/accountPolicy.js";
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
  const [message, setMessage] = useState(null);
  const lock = useRef(false);
  useNavigationRisk("draft", () => (email || name || password || confirmation) ? "Unsaved form changes may be lost if you leave." : "");
  function change(next) { setMode(next); setPassword(""); setConfirmation(""); setShow(false); setMessage(null); }
  const fields = { name, email, password, confirmation };
  const fieldFor = text => text.startsWith("Enter a full name") ? "name" : text.startsWith("Enter a valid email") ? "email" : text.startsWith("Password must") || text.startsWith("Password does not") ? "password" : text === "Passwords do not match." ? "confirmation" : null;
  function changeField(key, event, setter) {
    const { value, validity } = event.target;
    setter(value);
    setMessage(current => {
      if (!current?.field) return null;
      if (current.field !== key && !(current.field === "confirmation" && key === "password")) return current;
      // Use the existing validator for registration; native form constraints remain intact.
      if (key === current.field && validity && !validity.valid) return current;
      const next = { ...fields, [key]: value };
      return mode === "register" && fieldFor(validateRegistration(next)) === current.field ? current : null;
    });
  }
  function invalid(event) {
    event.preventDefault();
    const first = event.currentTarget.querySelector(":invalid");
    if (first !== event.target) return;
    setMessage(feedback(first.validationMessage, "error", null, first.name));
    first.focus();
  }
  const field = key => fieldAttributes("login-error-" + key, message?.field === key);
  const fieldMessage = key => message?.field === key && <Message id={"login-error-" + key} className="ui-message-field">{message.text}</Message>;
  async function submit(e) {
    return protectUpdateOperation("authentication request", async () => {
    e.preventDefault();
    const submittedForm = e.currentTarget;
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage(null);
    try {
      if (mode === "register") {
        // Partial Auth registration can be recovered in Pending Approval.
        await registerAccount(auth, { name, email, password, confirmation });
      } else if (mode === "reset") {
        try { await sendPasswordResetEmail(auth, email.trim()); }
        catch (error) { if (!["auth/user-not-found", "auth/invalid-credential"].includes(error.code)) throw error; }
        setMessage(feedback("If this email can receive a reset link, Firebase will send password reset instructions.", "success"));
      } else await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (error) {
      const messages = { "auth/email-already-in-use": "Unable to register. Try signing in or resetting your password.", "auth/invalid-credential": "Sign-in failed. Check your email and password.", "auth/network-request-failed": "Connection failed. Check your network and try again.", "auth/too-many-requests": "Too many requests. Please try later.", "auth/user-disabled": "This sign-in is disabled. Contact an Admin.", "auth/invalid-email": "Enter a valid email address." };
      const text = messages[error.code] || (error.code ? "Authentication request failed. Please try again." : error.message);
      const fieldName = fieldFor(text || "");
      setMessage(feedback(text, "error", null, fieldName));
      if (fieldName) focusField(submittedForm, fieldName);
    } finally { lock.current = false; setBusy(false); }

    });
  }
  return <main className="account-shell"><form className="account-card" onSubmit={submit} onInvalid={invalid}>
    <h1>{mode === "register" ? "Register account" : mode === "reset" ? "Reset password" : "Tournament Login"}</h1>
    {mode === "register" && <label>Full name<input aria-label="Full name" name="name" {...field("name")} value={name} onChange={e => changeField("name", e, setName)} required maxLength={100} autoComplete="name" />{fieldMessage("name")}</label>}
    <label>Email address<input aria-label="Email address" type="email" name="email" {...field("email")} value={email} onChange={e => changeField("email", e, setEmail)} required autoComplete="email" maxLength={254} />{fieldMessage("email")}</label>
    {mode !== "reset" && <><label>Password<input aria-label="Password" type={show ? "text" : "password"} name="password" {...field("password")} value={password} onChange={e => changeField("password", e, setPassword)} required autoComplete={mode === "register" ? "new-password" : "current-password"} />{fieldMessage("password")}</label>
      {mode === "register" && <label>Confirm password<input aria-label="Confirm password" type={show ? "text" : "password"} name="confirmation" {...field("confirmation")} value={confirmation} onChange={e => changeField("confirmation", e, setConfirmation)} required autoComplete="new-password" />{fieldMessage("confirmation")}</label>}
      <label className="account-check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show password</label></>}
    <button disabled={busy} type="submit">{busy ? "Please wait…" : mode === "register" ? "Register" : mode === "reset" ? "Send reset instructions" : "Sign In"}</button>
    {message && !message.field && <Message severity={message.severity}>{message.text}</Message>}
    {mode === "login" ? <div className="account-actions"><button type="button" disabled={busy} onClick={() => change("register")}>Register</button><button type="button" disabled={busy} onClick={() => change("reset")}>Forgot Password</button></div> : <button type="button" disabled={busy} onClick={() => change("login")}>Back to Login</button>}
  {footer}</form></main>;
}
