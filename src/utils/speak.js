import { createVoicePreference } from "./voicePreference.js";

const MAX_SPEECH_MS = 12000;

// Browser-only output adapter. The controller never queues historical speech.
export function createSpeechOutput({ onError = () => {}, onActivity = () => {}, onPlaybackBlocked = () => {} } = {}) {
  let timer;
  let current;
  const voicePreference = createVoicePreference();
  function cancel() {
    clearTimeout(timer);
    current = undefined;
    globalThis.window?.speechSynthesis?.cancel();
    onActivity();
  }
  function play(text) {
    const synthesis = globalThis.window?.speechSynthesis;
    if (!synthesis || !globalThis.SpeechSynthesisUtterance) {
      onError("Speech synthesis is unavailable in this browser.");
      return;
    }
    cancel();
    const utterance = new globalThis.SpeechSynthesisUtterance(text);
    utterance.rate = 0.9;
    const voice = voicePreference.resolve();
    // Leave both properties untouched for System Default, exactly as before.
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang; }
    current = utterance;
    const finished = () => {
      if (current === utterance) { current = undefined; clearTimeout(timer); }
      onActivity();
    };
    const blocked = () => {
      // A delayed refusal for a cancelled utterance must not invalidate the
      // current playback session or a later successful initialization.
      if (current === utterance) {
        onPlaybackBlocked();
        onError("Browser blocked audio playback. Please initialize audio again.");
      }
      finished();
    };
    utterance.onend = finished;
    utterance.onstart = onActivity;
    utterance.onerror = event => {
      if (event.error === "not-allowed") { blocked(); return; }
      if (!["canceled", "interrupted"].includes(event.error)) onError("Speech playback failed: " + event.error);
      finished();
    };
    timer = setTimeout(cancel, MAX_SPEECH_MS);
    try { synthesis.speak(utterance); }
    catch (error) {
      if (error?.name === "NotAllowedError") { blocked(); return; }
      finished();
      throw error;
    }
    onActivity();
  }
  function isBusy() {
    const synthesis = globalThis.window?.speechSynthesis;
    return Boolean(current || synthesis?.speaking || synthesis?.pending);
  }
  return { play, cancel, isBusy, voicePreference };
}
