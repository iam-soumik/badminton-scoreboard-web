import { detectDeviceModel } from "./deviceModel.js";

const LEGACY_PRODUCTION_PROJECT = "badminton-tournament-nasibpur";
let boundDeviceId = null;
export const DEVICE_IDENTITY_LOCK = "badminton-device-identity";

// Never allocate an identity from an unauthenticated caller or a render.
export function getDeviceId() { return boundDeviceId; }

// One origin-wide exclusive lock protects scoped allocation AND legacy owner
// migration (the old unscoped key was shared by all accounts). The same
// persistent scoped key is retained for installed builds and recovery journals.
export async function bindDeviceToUser(uid, storage = globalThis.localStorage, newId = () => crypto.randomUUID(), projectId = LEGACY_PRODUCTION_PROJECT, {
  locks = globalThis.navigator?.locks, signal, isCurrent = () => true, timeoutMs = 5000,
} = {}) {
  if (!uid || !projectId || !storage) throw new Error("Browser device storage is unavailable. Use a supported browser with site storage enabled.");
  const key = "deviceId:scope:" + JSON.stringify([projectId, uid]);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, timeoutMs);
  const checkCurrent = () => {
    if (controller.signal.aborted || !isCurrent()) throw new Error("Device identity verification was cancelled or timed out. Retry in this tab.");
  };
  const read = name => {
    const value = storage.getItem(name);
    if (value == null) return null;
    if (typeof value !== "string" || !value.trim() || value.includes("/")) throw new Error("Stored device identity is invalid. Contact the Admin; do not clear recovery storage.");
    return value;
  };
  const resolve = () => {
    checkCurrent();
    const scoped = read(key);
    if (scoped) return scoped;
    const legacyKey = "deviceId:uid:" + uid;
    const production = projectId === LEGACY_PRODUCTION_PROJECT;
    const legacy = production ? read(legacyKey) : null;
    const priorOwner = production ? read("deviceIdOwner") : null;
    const unscoped = production && (!priorOwner || priorOwner === uid) ? read("deviceId") : null;
    const id = legacy || unscoped || newId();
    if (typeof id !== "string" || !id.trim() || id.includes("/")) throw new Error("Device identity generation failed. Retry in a supported browser.");
    // Claim an ambiguous legacy ID only once. Never associate the old global
    // ID with a different account when allocating a new scoped identity.
    if (unscoped === id && !priorOwner) storage.setItem("deviceIdOwner", uid);
    storage.setItem(key, id);
    if (read(key) !== id) throw new Error("Device identity could not be saved. Enable persistent site storage and retry.");
    return id;
  };
  try {
    checkCurrent();
    let id;
    if (typeof locks?.request === "function") {
      id = await locks.request(DEVICE_IDENTITY_LOCK, { mode: "exclusive", signal: controller.signal }, resolve);
    } else {
      // Existing identities can still be inspected in read-only mode; unsafe
      // first-time allocation is forbidden without cross-tab coordination.
      id = read(key);
      if (!id) throw new Error("This browser cannot safely register a device across tabs. Use a browser supporting Web Locks (HTTPS or localhost).");
    }
    checkCurrent();
    boundDeviceId = id;
    return id;
  } catch (error) {
    checkCurrent();
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

export function clearDeviceBinding() { boundDeviceId = null; }

export const getDeviceInfo = async (browserNavigator = globalThis.navigator, { timeoutMs = 150 } = {}) => {
  const ua = browserNavigator?.userAgent || "";
  let uaData;
  try { uaData = browserNavigator?.userAgentData; } catch { /* unsupported */ }

  let platform = "Unknown";
  let browser = "Unknown";
  let deviceType = "Desktop";

  // Modern browsers (Chrome, Edge)
  if (uaData) {
    platform = uaData.platform || "Unknown";

    const brands = uaData.brands || [];

    // ✅ Remove fake brands
    const filtered = brands
      .map(b => b.brand)
      .filter(
        name =>
          !name.toLowerCase().includes("not") &&
          !name.toLowerCase().includes("brand")
      );

    // ✅ Pick best browser name
    if (filtered.includes("Google Chrome")) browser = "Chrome";
    else if (filtered.includes("Microsoft Edge")) browser = "Edge";
    else if (filtered.includes("Chromium")) browser = "Chromium";
    else browser = filtered[0] || "Unknown";

    deviceType = uaData.mobile ? "Mobile" : "Desktop";
  }
  else {
    // Fallback for Safari / older browsers
    if (/Android/i.test(ua)) platform = "Android";
    else if (/iPhone|iPad/i.test(ua)) platform = "iOS";
    else if (/Windows/i.test(ua)) platform = "Windows";
    else if (/Mac/i.test(ua)) platform = "MacOS";

    if (/Chrome/i.test(ua)) browser = "Chrome";
    else if (/Safari/i.test(ua)) browser = "Safari";
    else if (/Firefox/i.test(ua)) browser = "Firefox";
    else if (/Edg/i.test(ua)) browser = "Edge";

    deviceType = /Mobi|Android/i.test(ua) ? "Mobile" : "Desktop";
  }

  return { platform, browser, deviceType, ...await detectDeviceModel(ua, uaData, timeoutMs) };
};

export const buildSystemName = (info) => {
  return `${info.platform} · ${info.browser} · ${info.deviceType}`;
};
