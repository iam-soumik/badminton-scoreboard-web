export function getPrimaryPullStage({ primaryAssignmentPending, pullDetails }) {
  if (!primaryAssignmentPending) return "ready";
  return pullDetails ? "confirm" : "pull";
}
