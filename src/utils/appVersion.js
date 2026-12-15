/* global __APP_BUILD__ */
// The Vite build injects the same immutable object emitted as version.json.
export const APP_BUILD = typeof __APP_BUILD__ === "undefined" ? null : __APP_BUILD__;
export const VERSION_MANIFEST = "version.json";

export function validBuild(value) {
  return Boolean(value && value.environment === "production" &&
    typeof value.projectId === "string" && value.projectId.length > 0 &&
    typeof value.version === "string" && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value.version) &&
    typeof value.buildId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.buildId) &&
    typeof value.builtAt === "string" && Number.isFinite(Date.parse(value.builtAt)) &&
    (value.commit === null || (typeof value.commit === "string" && /^[0-9a-f]{40,64}$/i.test(value.commit))) &&
    (value.dirty === null || typeof value.dirty === "boolean"));
}
export const formatBuild = build => build ? `v${build.version} · ${build.buildId ? build.buildId.slice(0, 8) : "dev"}` : "Development";

// Different build IDs (not a version/timestamp comparison) detect rollback too.
export function availableBuild(current, deployed) {
  if (!validBuild(deployed) || deployed.projectId !== current?.projectId) throw new Error("Invalid or wrong-project version manifest");
  if (deployed.buildId === current.buildId && ["version", "builtAt", "commit", "dirty"].some(key => deployed[key] !== current[key])) throw new Error("Inconsistent version identity");
  return deployed.buildId === current.buildId ? null : deployed;
}
