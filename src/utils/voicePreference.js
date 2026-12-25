// Original browser-wide URI remains a read-only fallback for scoped preferences.
export const VOICE_STORAGE_KEY = "badminton.announcementVoiceURI";

function speechSynthesis() { return globalThis.window?.speechSynthesis; }

const accents = new Map([
  ["en-in", "Indian English"], ["en-gb", "British English"], ["en-us", "American English"],
  ["en-au", "Australian English"], ["en-ca", "Canadian English"], ["en-ie", "Irish English"],
  ["en-nz", "New Zealand English"], ["en-za", "South African English"],
]);
const priority = [...accents.keys()];
const locale = lang => (lang || "").trim().replaceAll("_", "-").toLowerCase();
const rank = lang => {
  const index = priority.indexOf(locale(lang));
  return index < 0 ? priority.length : index;
};

export function voiceAccent(lang) {
  return accents.get(locale(lang)) || "Other English";
}

export function voiceId(voice) {
  return voice.voiceURI || "name:" + JSON.stringify([locale(voice.lang), voice.name, voice.localService]);
}

export function englishVoices(synthesis = speechSynthesis()) {
  let voices;
  try { voices = synthesis?.getVoices?.() || []; } catch { return []; }
  const unique = new Map();
  for (const voice of voices) {
    if (!(voice?.name || voice?.voiceURI) || !/^en(?:-|$)/.test(locale(voice.lang))) continue;
    const id = voiceId(voice);
    if (!unique.has(id)) unique.set(id, voice);
  }
  return [...unique.values()].sort((a, b) =>
    rank(a.lang) - rank(b.lang) || locale(a.lang).localeCompare(locale(b.lang)) || (a.name || a.voiceURI).localeCompare(b.name || b.voiceURI));
}

// Only the visible selector listens for voiceschanged; no polling or backend.
export function watchEnglishVoices(onVoices, synthesis = speechSynthesis()) {
  let active = true;
  const refresh = () => { if (active) onVoices(englishVoices(synthesis)); };
  synthesis?.addEventListener?.("voiceschanged", refresh);
  refresh();
  return () => {
    active = false;
    synthesis?.removeEventListener?.("voiceschanged", refresh);
  };
}

export function createVoicePreference({ identity, getStorage = () => globalThis.window?.localStorage, getSynthesis = speechSynthesis } = {}) {
  const { projectId, userId, deviceId } = identity || {};
  const key = projectId && userId && deviceId
    ? VOICE_STORAGE_KEY + ":" + JSON.stringify([projectId, userId, deviceId])
    : VOICE_STORAGE_KEY;
  let selected = "";
  try {
    const storage = getStorage();
    selected = storage?.getItem(key) ?? (key !== VOICE_STORAGE_KEY ? storage?.getItem(VOICE_STORAGE_KEY) : "") ?? "";
  } catch { /* storage can be unavailable */ }
  return {
    get selected() { return selected; },
    voices: () => englishVoices(getSynthesis()),
    watch: onVoices => watchEnglishVoices(onVoices, getSynthesis()),
    select(uri) {
      // Never trust a stale or injected dropdown value. A missing saved voice
      // remains a preference until the operator explicitly chooses another.
      if (uri !== "" && !englishVoices(getSynthesis()).some(voice => voiceId(voice) === uri)) return false;
      selected = uri;
      try {
        const storage = getStorage();
        // An explicit scoped System Default must override an old browser-wide choice.
        if (uri || key !== VOICE_STORAGE_KEY) storage?.setItem(key, uri);
        else storage?.removeItem(key);
      } catch { /* retain the choice in memory for this screen session */ }
      return true;
    },
    resolve: () => selected ? englishVoices(getSynthesis()).find(voice => voiceId(voice) === selected) : undefined,
  };
}
