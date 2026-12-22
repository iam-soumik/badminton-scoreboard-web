import { createElement as h } from "react";
import Message from "./Message.js";
import GuideHelp from "./GuideHelp.js";
import { isPrimaryPullConfirmed } from "../utils/deviceAuthority.js";

// Presentation only: the existing device record is not proof of live authority.
// The Scoreboard still performs all server verification and recovery checks.
export function hasPendingPrimaryPull(device, tournamentId = device?.authorityTournamentId) {
  return Boolean(device?.mode === "primary" && !device.deleted && !device.retired &&
    !isPrimaryPullConfirmed(device, tournamentId));
}

export function needsHomeHandoverGuidance(device) {
  return hasPendingPrimaryPull(device) || Boolean(device?.mode === "primary" && !device.deleted && !device.retired &&
    device.primaryAssignmentEpoch != null && device._serverVerified === false);
}

export const owningTabGuidance = "Use the tab that owns this device's scoring session. Do not interrupt an active match. To request ownership here, safely close the owning tab, then reload this tab. A supported browser lock is required.";
export const assignedPrimaryGuidance = "On the assigned Primary device, open Scoreboard, select Pull Latest Match State, review and select Confirm Restored State. Scoring remains locked until the existing readiness checks pass.";

export function PrimaryHandoverNotice({ device, tabGranted, navigate }) {
  if (!needsHomeHandoverGuidance(device)) return null;
  return h("section", { className: "primary-pull-panel error handover-guidance", "aria-label": "Primary handover action required" },
    h(Message, null,
      h("strong", null, "Primary device — Action required"),
      h("p", null, !hasPendingPrimaryPull(device)
        ? "The recorded Pull confirmation is not yet server verified. Open Scoreboard to verify readiness; Pull again only if requested."
        : device._serverVerified
        ? "This device is now Primary. Open the Scoreboard and pull the latest match state before starting or continuing scoring."
        : "The recorded Primary assignment requires mandatory Pull. Open the Scoreboard to verify the assignment and recover the latest state."),
      h("p", null, "Scoring remains disabled until mandatory Pull, review and confirmation are completed and all readiness checks pass."),
      tabGranted !== true && h("p", null, tabGranted === false ? owningTabGuidance : "Wait for this tab's scoring-session ownership to be verified.")),
    h("button", { type: "button", className: "utility-btn handover-action", disabled: tabGranted !== true,
      onClick: () => { if (tabGranted === true) navigate("scoreboard"); } }, "Go to Scoreboard"));
}

export function PrimaryPullSteps({ device, primaryAssignmentPending, primaryReady, pullDetails, pullStatus,
  pullError, tabGranted, recoveryBlocked, onPull, onConfirm }) {
  if (device?.mode !== "primary" || device.deleted || device.retired) return null;
  if (primaryReady && tabGranted === true && !primaryAssignmentPending) {
    return h("div", { className: "primary-pull-panel success", role: "status" }, "Primary ready for scoring.");
  }
  if (!hasPendingPrimaryPull(device) && !primaryAssignmentPending) {
    // Confirmation may be written before the verified device snapshot and
    // recovery-ready state agree. Do not present a new Pull or scoring-ready claim.
    return pullDetails && ["confirming", "confirmed"].includes(pullStatus)
      ? h(Message, { severity: "info" }, "Waiting for verified Primary readiness. Scoring remains locked.") : null;
  }
  const acknowledged = pullStatus === "confirmed" && primaryAssignmentPending && Boolean(pullDetails);
  const canReview = Boolean(pullDetails) && ["pulled", "confirming"].includes(pullStatus);
  const failedConfirmation = Boolean(pullDetails) && pullStatus === "failed";
  const busy = ["pulling", "confirming"].includes(pullStatus);
  const permitted = primaryAssignmentPending && tabGranted === true && !recoveryBlocked && !busy;
  const step = acknowledged || canReview ? 2 : 1;
  return h("section", { className: "primary-pull-panel error handover-guidance", "aria-label": "Mandatory Pull workflow" },
    h(Message, null, h("strong", null, "Primary device — Action required"),
      h("p", null, "Scoring remains locked until the latest match state is pulled, reviewed and confirmed, and authority and recovery checks pass.")),
    h("ol", { className: "handover-steps" },
      ["Pull Latest Match State", "Review and Confirm", "Ready for Scoring"].map((label, index) =>
        h("li", { key: label, "aria-current": step === index + 1 ? "step" : undefined }, label))),
    tabGranted !== true && h(Message, null, tabGranted === false ? owningTabGuidance : "Waiting for scoring-session ownership verification."),
    recoveryBlocked && h(Message, null, "Resolve the existing local recovery restriction before completing mandatory Pull."),
    !primaryAssignmentPending
      ? h(Message, { severity: "info" }, "Waiting for the current Primary assignment and live state to be verified. Pull is not available yet.")
      : acknowledged
        ? h(Message, { severity: "info" }, "Confirmation acknowledged. Waiting for the verified assignment and recovery readiness. Do not score yet.")
        : canReview
          ? h("div", { className: "handover-next" },
              h("p", null, pullDetails.hasLiveMatch ? "Latest match state restored from the server. Review match identity, scores, players, positions and rally history before confirming." : "Server confirmed that no live match exists. Confirm only if this is expected."),
              h("button", { type: "button", className: "utility-btn handover-action", disabled: !permitted,
                onClick: onConfirm }, pullStatus === "confirming" ? "Confirming…" : "Confirm Restored State"))
          : h("div", { className: "handover-next" },
              h("p", null, failedConfirmation ? "Pull or confirmation failed. Pull the latest state again, review it, then confirm. Do not score until confirmation is acknowledged." : "Retrieve the current server state before reviewing it."),
              h("button", { type: "button", className: "utility-btn handover-action", disabled: !permitted,
                onClick: onPull }, pullStatus === "pulling" ? "Pulling…" : failedConfirmation ? "Retry Pull Latest Match State" : "Pull Latest Match State")),
    pullError && primaryAssignmentPending && pullStatus !== "confirmed" && h(Message, null,
      pullError, !failedConfirmation && " Check the connection and retry Pull when available."),
    h(GuideHelp, { sectionId: "primary-pull", label: "Mandatory Pull help" }));
}
