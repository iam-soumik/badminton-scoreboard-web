import { useEffect, useState } from "react";
import { voiceAccent } from "../utils/voicePreference.js";

// Mounted only for the confirmed assigned output device. Selection never
// invokes playback, reinitialization, or the live-state controller.
export default function AudioVoiceSelector({ preference }) {
  const [voices, setVoices] = useState(() => preference.voices());
  const [selected, setSelected] = useState(() => preference.selected);
  useEffect(() => preference.watch(setVoices), [preference]);
  const missing = Boolean(selected && !voices.some(voice => voice.voiceURI === selected));
  return <div className="audio-voice-selector">
    <label>
      <span>Voice</span>
      <select value={selected} onChange={event => {
        if (preference.select(event.target.value)) setSelected(preference.selected);
      }}>
        <option value="">System Default</option>
        {missing && <option value={selected} disabled>Saved voice unavailable — using System Default</option>}
        {["Indian English", "British English", "American English", "Other English"].map(accent => {
          const group = voices.filter(voice => voiceAccent(voice.lang) === accent);
          return group.length > 0 && <optgroup label={accent} key={accent}>
            {group.map(voice => <option value={voice.voiceURI} key={voice.voiceURI}>{voice.name} ({voice.lang})</option>)}
          </optgroup>;
        })}
      </select>
    </label>
    {voices.length === 0 && <span className="audio-voice-note ui-message--warning">No selectable local English voices available yet.</span>}
    {missing && <span className="audio-voice-note ui-message--warning">Using the system default until the saved voice is available.</span>}
  </div>;
}
