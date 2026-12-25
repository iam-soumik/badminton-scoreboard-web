import { useEffect, useState } from "react";
import { voiceAccent, voiceId } from "../utils/voicePreference.js";

// Mounted for the locally enabled owning audio session. Selection never
// invokes playback, reinitialization, or the live-state controller.
export default function AudioVoiceSelector({ preference }) {
  const [voices, setVoices] = useState(() => preference.voices());
  const [selected, setSelected] = useState(() => preference.selected);
  useEffect(() => preference.watch(setVoices), [preference]);
  const missing = Boolean(selected && !voices.some(voice => voiceId(voice) === selected));
  const groups = new Map();
  for (const voice of voices) {
    const accent = voiceAccent(voice.lang);
    if (!groups.has(accent)) groups.set(accent, []);
    groups.get(accent).push(voice);
  }
  return <div className="audio-voice-selector">
    <label>
      <span>Voice</span>
      <select value={selected} onFocus={() => setVoices(preference.voices())} onChange={event => {
        if (preference.select(event.target.value)) setSelected(preference.selected);
      }}>
        <option value="">System Default</option>
        {missing && <option value={selected} disabled>Saved voice unavailable — using System Default</option>}
        {[...groups].map(([accent, group]) => (
          <optgroup label={accent} key={accent}>
            {group.map(voice => <option value={voiceId(voice)} key={voiceId(voice)}>
              {voice.name || voice.voiceURI} ({voice.lang}){voice.localService === true ? " - Local" : voice.localService === false ? " - Network" : ""}
            </option>)}
          </optgroup>
        ))}
      </select>
    </label>
    {voices.length === 0 && <span className="audio-voice-note ui-message--warning">No English voices reported yet. Try System Default or check device speech settings.</span>}
    {voices.length === 1 && <span className="audio-voice-note">This browser reports one English voice. Check device speech settings for more.</span>}
    {voices.some(voice => voice.localService === false) && <span className="audio-voice-note">Network voices may send speech text online.</span>}
    {missing && <span className="audio-voice-note ui-message--warning">Using the system default until the saved voice is available.</span>}
  </div>;
}
