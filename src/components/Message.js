import { createElement } from "react";

// Explicit severity at the point of the operation, not inference from wording.
export const feedback = (text, severity = "error", target = null, field = null) => ({ text, severity, target, field });
export const fieldAttributes = (id, invalid) => invalid ? { "aria-invalid": true, "aria-describedby": id } : {};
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
