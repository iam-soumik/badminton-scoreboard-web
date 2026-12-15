// A voice is a preference of this browser/device, not tournament or account data.
export const VOICE_STORAGE_KEY = "badminton.announcementVoiceURI";

function speechSynthesis() { return globalThis.window?.speechSynthesis; }

const accentOrder = new Map([["en-in", 0], ["en-gb", 1], ["en-us", 2]]);

export function englishVoices(synthesis = speechSynthesis()) {
  let voices;
  try { voices = synthesis?.getVoices?.() || []; } catch { return []; }
  const unique = new Map();
  for (const voice of voices) {
    // Explicitly remote voices may need an internet service. Never introduce
    // that dependency; older browsers may not report localService at all.
    if (!voice?.voiceURI || !/^en(?:-|$)/i.test(voice.lang || "") || voice.localService === false) continue;
    if (!unique.has(voice.voiceURI)) unique.set(voice.voiceURI, voice);
  }
  return [...unique.values()].sort((a, b) =>
    (accentOrder.get(a.lang.toLowerCase()) ?? 3) - (accentOrder.get(b.lang.toLowerCase()) ?? 3) ||
    a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

export function voiceAccent(lang) {
  return ({ "en-in": "Indian English", "en-gb": "British English", "en-us": "American English" })[lang.toLowerCase()] || "Other English";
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

export function createVoicePreference({ getStorage = () => globalThis.window?.localStorage, getSynthesis = speechSynthesis } = {}) {
  let selected = "";
  try { selected = getStorage()?.getItem(VOICE_STORAGE_KEY) || ""; } catch { /* storage can be unavailable */ }
  return {
    get selected() { return selected; },
    voices: () => englishVoices(getSynthesis()),
    watch: onVoices => watchEnglishVoices(onVoices, getSynthesis()),
    select(uri) {
      // Never trust a stale or injected dropdown value. A missing saved voice
      // remains a preference until the operator explicitly chooses another.
      if (uri !== "" && !englishVoices(getSynthesis()).some(voice => voice.voiceURI === uri)) return false;
      selected = uri;
      try {
        const storage = getStorage();
        if (uri) storage?.setItem(VOICE_STORAGE_KEY, uri);
        else storage?.removeItem(VOICE_STORAGE_KEY);
      } catch { /* retain the choice in memory for this screen session */ }
      return true;
    },
    resolve: () => selected ? englishVoices(getSynthesis()).find(voice => voice.voiceURI === selected) : undefined,
  };
}
