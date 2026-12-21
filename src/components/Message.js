import { createElement } from "react";

// Explicit severity at the point of the operation, not inference from wording.
export const feedback = (text, severity = "error", target = null, field = null) => ({ text, severity, target, field });
export const fieldAttributes = (id, invalid) => invalid ? { "aria-invalid": true, "aria-describedby": id } : {};
// Local presentation state only. Authoritative form/transaction validation stays separate.
export const pristineValidation = () => ({ touched: {}, dirty: {}, submitted: false });
export function validationEvent(state, event, field) {
  if (event === "reset") return pristineValidation();
  if (event === "submit") return { ...state, submitted: true };
  const key = event === "blur" ? "touched" : "dirty";
  return { ...state, [key]: { ...state[key], [field]: true } };
}
export const visibleFieldError = (state, field, reason) => state.submitted || state.touched[field] ? reason : "";
export const waitingDataSeverity = (datasets, verified = true) => verified && datasets.every(item =>
  item.status === "ready" || (["not-loaded", "loading", "refreshing"].includes(item.status) && !item.error) ||
  (item.status === "stale" && item.error === "Waiting for acknowledged changes to appear.")) ? "info" : "error";
export const nativeValidationReason = target => target.validity?.valid === false ? target.validationMessage || "Enter a valid value." : "";
export function focusField(form, name) {
  form?.elements?.namedItem(name)?.focus?.();
}

export default function Message({ children, severity = "error", id, className = "", ...props }) {
  if (!children) return null;
  const label = { error: "Error", warning: "Warning", success: "Success", info: "Information" }[severity];
  return createElement("div", { ...props, id, role: severity === "error" ? "alert" : "status", className: `ui-message ui-message--${severity} ${className}`.trim() },
    createElement("span", { className: "ui-message-icon", "aria-hidden": true }, { error: "!", warning: "!", success: "✓", info: "i" }[severity]),
    createElement("div", { className: "ui-message-body" }, createElement("span", { className: "ui-message-sr" }, `${label}: `), children));
}
