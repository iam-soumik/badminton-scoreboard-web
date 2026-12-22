/** A device's audio preference is local, not a server permission. */
export function audioPreferenceKey({ projectId, userId, deviceId } = {}) {
  return projectId && userId && deviceId ? "badminton.audioEnabled:" + JSON.stringify([projectId, userId, deviceId]) : null;
}

export function createAudioPreference(identity, { storage = () => globalThis.window?.localStorage, eventTarget = globalThis.window } = {}) {
  const key = audioPreferenceKey(identity);
  let enabled = false, error = "", failedSave = false;
  function read() {
    if (failedSave) return false;
    try {
      const target = storage();
      if (!key || !target) throw new Error("Storage unavailable");
      enabled = target.getItem(key) !== "off";
      error = "";
    } catch {
      // Do not silently turn on an output when an existing mute cannot be read.
      enabled = false;
      error = "Audio preference storage is unavailable. Enable site storage to safely use audio.";
    }
    return enabled;
  }
  read();
  return {
    key, get enabled() { return enabled; }, get error() { return error; },
    refresh: read,
    set(next) {
      try {
        const target = storage();
        if (!key || !target) throw new Error("Storage unavailable");
        target.setItem(key, next ? "on" : "off");
        failedSave = false; read();
      } catch {
        failedSave = true; enabled = false;
        error = "Audio preference could not be saved. Audio remains muted; enable site storage and retry.";
      }
      return enabled;
    },
    watch(onChange) {
      const handle = event => {
        if (event.key !== key && event.key !== null) return;
        // Read the current persisted value, not a potentially stale storage event.
        read(); onChange(enabled, error);
      };
      eventTarget?.addEventListener?.("storage", handle);
      return () => eventTarget?.removeEventListener?.("storage", handle);
    },
  };
}
