// Informational browser metadata only. Exact allowlist; unrecognized models
// retain their reported value rather than guessing a commercial name.
const samsung = {
  "SM-S911": "Samsung Galaxy S23",
  "SM-S916": "Samsung Galaxy S23+",
  "SM-S918": "Samsung Galaxy S23 Ultra",
  "SM-S921": "Samsung Galaxy S24",
  "SM-S926": "Samsung Galaxy S24+",
  "SM-S928": "Samsung Galaxy S24 Ultra",
};
const names = new Map();
for (const [prefix, name] of Object.entries(samsung)) {
  const variants = ["B", "B/DS", "U"];
  if (["SM-S911", "SM-S916", "SM-S918", "SM-S926"].includes(prefix)) variants.push("U1");
  for (const suffix of variants) names.set(prefix + suffix, name);
}
for (const model of ["Pixel 9", "Pixel 9 Pro"]) names.set(model.toUpperCase(), "Google " + model);

export function normalizeModel(value) {
  if (typeof value !== "string") return "";
  const model = value.trim();
  // Only the browser's model hint or a recognizable UA model token. Exclude
  // reduced UA placeholders, generic platform labels and numeric identifiers.
  if (!model || model.length > 80 || !/^[a-z0-9][a-z0-9 ._+()/-]*$/i.test(model) ||
      /^(?:K|unknown|android|mobile|tablet|linux|windows|macintosh|wv|generic|none|undefined|null|\d+)$/i.test(model)) return "";
  return model;
}
export function modelMetadata(value) {
  const deviceModel = normalizeModel(value);
  return deviceModel ? { deviceModel, deviceModelName: names.get(deviceModel.toUpperCase()) || deviceModel } : {};
}
export function fallbackModel(ua) {
  if (/\biPhone\b/i.test(ua)) return "iPhone";
  if (/\biPad\b/i.test(ua)) return "iPad";
  // Android's traditional UA sometimes includes the model before Build/.
  const match = ua.match(/\bAndroid\s+[\d.]+;([^)]*)\)/i);
  if (!match) return "";
  const tokens = match[1].split(";").map(part => part.trim());
  for (const token of tokens) {
    const build = token.match(/^(.+?)\s+Build\//i);
    if (build) {
      const model = normalizeModel(build[1]);
      if (model && !/^[a-z]{2}(?:[-_][a-z]{2})?$/i.test(model)) return model;
    }
    if (/^(?:SM-[a-z0-9/-]+|Pixel\s+[a-z0-9 ]+)$/i.test(token)) return normalizeModel(token);
  }
  return "";
}
export async function detectDeviceModel(ua, uaData, timeoutMs = 150) {
  if (uaData?.platform === "Android" || /\bAndroid\b/i.test(ua)) {
    let timer;
    try {
      if (typeof uaData?.getHighEntropyValues === "function") {
        const hint = await Promise.race([
          Promise.resolve(uaData.getHighEntropyValues(["model"])),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
        ]);
        const detected = modelMetadata(hint?.model);
        if (detected.deviceModel) return detected;
      }
    } catch { /* optional browser capability */ }
    finally { clearTimeout(timer); }
  }
  return modelMetadata(fallbackModel(ua));
}

// Do not erase an earlier observation when a browser withholds its hint.
export function deviceModelPatch(existing, info) {
  const next = modelMetadata(info?.deviceModel);
  if (!next.deviceModel || (next.deviceModel === existing?.deviceModel && next.deviceModelName === existing?.deviceModelName)) return {};
  return next;
}
export function deviceLabels(device, fallback = "Device") {
  const nick = typeof device?.nickName === "string" ? device.nickName.trim() : "";
  const model = device?.deviceModelName || device?.deviceModel || "";
  const system = device?.systemName || "";
  const title = nick || model || system || fallback;
  return { title, model: model !== title ? model : "", system: system !== title && system !== model ? system : "",
    raw: device?.deviceModel && device.deviceModel !== model && device.deviceModel !== title ? device.deviceModel : "" };
}
export function deviceDisplayName(device, fallback = "Device") {
  const { title, model } = deviceLabels(device, fallback);
  return model ? title + " · " + model : title;
}
