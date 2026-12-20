import { detectDeviceModel } from "./deviceModel.js";

const LEGACY_PRODUCTION_PROJECT = "badminton-tournament-nasibpur";
let boundDeviceId = null;

export function getDeviceId() {
  if (boundDeviceId) return boundDeviceId;
  // Existing callers outside authenticated initialization retain legacy behavior.
  let deviceId = localStorage.getItem("deviceId");
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem("deviceId", deviceId);
  }
  return deviceId;
}

// projectId is deliberately part of the persistence key. The production
// migration retains the old UID-specific identity and never clears journals.
// A demo project must not inherit an ambiguous unscoped production identity.
export function bindDeviceToUser(uid, storage = localStorage, newId = () => crypto.randomUUID(), projectId = LEGACY_PRODUCTION_PROJECT) {
  const key = "deviceId:scope:" + JSON.stringify([projectId, uid]);
  let scoped = storage.getItem(key);
  if (!scoped) {
    const legacyKey = "deviceId:uid:" + uid;
    const priorOwner = storage.getItem("deviceIdOwner");
    const legacy = projectId === LEGACY_PRODUCTION_PROJECT && (storage.getItem(legacyKey) || (!priorOwner || priorOwner === uid ? storage.getItem("deviceId") : null));
    scoped = legacy || newId();
    storage.setItem(key, scoped);
    if (projectId === LEGACY_PRODUCTION_PROJECT) {
      storage.setItem(legacyKey, scoped);
      storage.setItem("deviceIdOwner", uid);
    }
  }
  // Module-local binding prevents another tab's login from changing this
  // tab's owner identity. Never write the global legacy ID in emulator mode.
  boundDeviceId = scoped;
  return scoped;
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
