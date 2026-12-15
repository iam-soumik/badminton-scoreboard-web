import { availableBuild, validBuild, VERSION_MANIFEST } from "./appVersion.js";

export const UPDATE_INTERVAL_MS = 15 * 60 * 1000;
export const UPDATE_THROTTLE_MS = 60 * 1000;
export const MANUAL_THROTTLE_MS = 5000;

export function createVersionChecker({ current, baseUrl, fetcher = globalThis.fetch, online = () => true, now = Date.now,
  publish = () => {}, throttle = UPDATE_THROTTLE_MS, manualThrottle = MANUAL_THROTTLE_MS, timeout = 8000 }) {
  let pending = null, last = -Infinity, candidate = null;
  function check({ manual = false, force = false } = {}) {
    if (!validBuild(current)) return Promise.resolve({ status: "development", candidate: null });
    if (!online()) { const result = { status: "offline", candidate }; publish(result); return Promise.resolve(result); }
    if (pending) return force ? pending.then(() => check({ force: true })) : pending;
    if (!force && now() - last < (manual ? manualThrottle : throttle)) return Promise.resolve({ status: "throttled", candidate });
    last = now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const url = new URL(VERSION_MANIFEST, baseUrl);
    url.searchParams.set("check", String(last));
    publish({ status: "checking", candidate });
    pending = Promise.resolve().then(async () => {
      try {
        const response = await fetcher(url.href, { cache: "no-store", credentials: "same-origin", signal: controller.signal });
        if (!response.ok) throw new Error("Version manifest unavailable");
        if (!response.headers?.get("content-type")?.includes("application/json")) throw new Error("Invalid version response type");
        const raw = await response.text();
        if (raw.length > 4096) throw new Error("Version manifest too large");
        candidate = availableBuild(current, JSON.parse(raw));
        const result = { status: candidate ? "available" : "current", candidate };
        publish(result); return result;
      } catch {
        const result = { status: "unavailable", candidate }; publish(result); return result;
      } finally { clearTimeout(timer); pending = null; }
    });
    return pending;
  }
  return { check };
}

// Never treat a successful check or a change in safety as consent to reload.
export async function confirmUpdate({ expected, gate, inspectRecovery, check, confirmed, navigate, allowSame = false }) {
  if (!confirmed) return { updated: false, reason: "Update cancelled." };
  const initial = gate();
  if (initial) return { updated: false, reason: initial };
  try {
    const result = await check({ force: true });
    if (!(result.status === "available" && result.candidate?.buildId === expected?.buildId) && !(allowSame && result.status === "current")) return { updated: false, reason: "Deployed build could not be reverified or changed. Check again." };
    const recovery = await inspectRecovery();
    if (recovery) return { updated: false, reason: recovery };
    const finalReason = gate(); // No awaits between this check and explicit navigation.
    if (finalReason) return { updated: false, reason: finalReason };
    navigate(); return { updated: true };
  } catch { return { updated: false, reason: "Cannot verify that updating is safe. Keep this session open." }; }
}
