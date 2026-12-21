import Message from "./Message.js";
import AudioVoiceSelector from "./AudioVoiceSelector.jsx";

export default function AudioPlaybackStatus({ audio }) {
  return <div className="audio-playback-status" role="status">
    {audio.selected ? (audio.initialized ? "🔊 Audio initialized." : "🔊 Audio assigned to this device. Please initialize audio.") : "🔇 Match audio muted"}
    {audio.selected && <>
      <button type="button" className={audio.initialized ? "utility-btn" : "utility-btn audio-initialize-required"} onClick={audio.initialized ? audio.test : audio.initialize}>{audio.initialized ? "Test Audio" : "Initialize Audio"}</button>
      <AudioVoiceSelector preference={audio.voicePreference} />
    </>}
    {audio.error && <Message>{audio.error}</Message>}
  </div>;
}
