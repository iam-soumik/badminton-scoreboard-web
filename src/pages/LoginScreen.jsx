import Message, { feedback, fieldAttributes, focusField, pristineValidation, validationEvent, visibleFieldError, nativeValidationReason } from "../components/Message.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../firebase/auth";
import { registrationFieldErrors } from "../utils/accountPolicy.js";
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
  const [validation, setValidation] = useState(pristineValidation);
  const [nativeErrors, setNativeErrors] = useState({});
  const resetValidation = () => { setValidation(pristineValidation()); setNativeErrors({}); };
  const lock = useRef(false);
  useNavigationRisk("draft", () => (email || name || password || confirmation) ? "Unsaved form changes may be lost if you leave." : "");
  function change(next) { resetValidation(); setMode(next); setPassword(""); setConfirmation(""); setShow(false); setMessage(null); }
  const fields = { name, email, password, confirmation };
  const fieldFor = text => text.startsWith("Enter a full name") ? "name" : text.startsWith("Enter a valid email") ? "email" : text.startsWith("Password must") || text.startsWith("Password does not") ? "password" : text === "Passwords do not match." ? "confirmation" : null;
  const localErrors = mode === "register" ? registrationFieldErrors(fields) : {};
  function recordNative(key, target) {
    setNativeErrors(current => ({ ...current, [key]: nativeValidationReason(target) }));
  }
  function changeField(key, event, setter) {
    setter(event.target.value);
    setValidation(current => validationEvent(current, "change", key));
    recordNative(key, event.target);
    setMessage(current => current?.field && current.field !== key && !(current.field === "confirmation" && key === "password") ? current : null);
  }
  function blurField(key, event) {
    setValidation(current => validationEvent(current, "blur", key));
    recordNative(key, event.target);
  }
  function invalid(event) {
    event.preventDefault();
    setValidation(current => validationEvent(current, "submit"));
    const first = event.currentTarget.querySelector(":invalid");
    const target = event.target;
    setNativeErrors(current => ({ ...current, [target.name]: target.validationMessage }));
    setMessage(null);
    if (first === target) first.focus();
  }
  const reason = key => visibleFieldError(validation, key, localErrors[key] || nativeErrors[key] || "") || (message?.field === key ? message.text : "");
  const field = key => fieldAttributes("login-error-" + key, Boolean(reason(key)));
  const fieldMessage = key => reason(key) && <Message id={"login-error-" + key} className="ui-message-field">{reason(key)}</Message>;
  async function submit(e) {
    return protectUpdateOperation("authentication request", async () => {
    e.preventDefault();
    const submittedForm = e.currentTarget;
    if (lock.current) return;
    setValidation(current => validationEvent(current, "submit"));
    lock.current = true; setBusy(true); setMessage(null);
    try {
      if (mode === "register") {
        // Partial Auth registration can be recovered in Pending Approval.
        await registerAccount(auth, { name, email, password, confirmation });
        resetValidation();
      } else if (mode === "reset") {
        try { await sendPasswordResetEmail(auth, email.trim()); }
        catch (error) { if (!["auth/user-not-found", "auth/invalid-credential"].includes(error.code)) throw error; }
        resetValidation();
        setMessage(feedback("If this email can receive a reset link, Firebase will send password reset instructions.", "success"));
      } else { await signInWithEmailAndPassword(auth, email.trim(), password); resetValidation(); }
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
    {mode === "register" && <label>Full name<input aria-label="Full name" name="name" {...field("name")} onBlur={e => blurField("name", e)} value={name} onChange={e => changeField("name", e, setName)} required maxLength={100} autoComplete="name" />{fieldMessage("name")}</label>}
    <label>Email address<input aria-label="Email address" type="email" name="email" {...field("email")} onBlur={e => blurField("email", e)} value={email} onChange={e => changeField("email", e, setEmail)} required autoComplete="email" maxLength={254} />{fieldMessage("email")}</label>
    {mode !== "reset" && <><label>Password<input aria-label="Password" type={show ? "text" : "password"} name="password" {...field("password")} onBlur={e => blurField("password", e)} value={password} onChange={e => changeField("password", e, setPassword)} required autoComplete={mode === "register" ? "new-password" : "current-password"} />{fieldMessage("password")}</label>
      {mode === "register" && <label>Confirm password<input aria-label="Confirm password" type={show ? "text" : "password"} name="confirmation" {...field("confirmation")} onBlur={e => blurField("confirmation", e)} value={confirmation} onChange={e => changeField("confirmation", e, setConfirmation)} required autoComplete="new-password" />{fieldMessage("confirmation")}</label>}
      <label className="account-check"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show password</label></>}
    <button disabled={busy} type="submit">{busy ? "Please wait…" : mode === "register" ? "Register" : mode === "reset" ? "Send reset instructions" : "Sign In"}</button>
    {message && !message.field && <Message severity={message.severity}>{message.text}</Message>}
    {mode === "login" ? <div className="account-actions"><button type="button" disabled={busy} onClick={() => change("register")}>Register</button><button type="button" disabled={busy} onClick={() => change("reset")}>Forgot Password</button></div> : <button type="button" disabled={busy} onClick={() => change("login")}>Back to Login</button>}
  {footer}</form></main>;
}
