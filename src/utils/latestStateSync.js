/**
 * Serializes state writes while retaining only the newest local snapshot.
 * The caller's writer must resolve only after the backend acknowledges it.
 */
export function createLatestStateSync({ write, onStatus = () => {} }) {
  let latest = null;
  let inFlight = null;
  let acknowledgedRevision = 0;
  let acknowledgedIdentity = null;
  let lastError = null;

  function getIdentity(snapshot) {
    return snapshot.identity || `${snapshot.tournamentMatchNumber}:${snapshot.prematch?.tournamentMatchId || snapshot.prematch?.matchId || snapshot.prematch?.matchLabel || "unselected"}`;
  }

  function status() {
    return {
      state: lastError ? "failed" : inFlight || latest ? "syncing" : "synced",
      latestRevision: latest?.revision ?? acknowledgedRevision,
      acknowledgedRevision,
      acknowledgedIdentity,
      error: lastError,
    };
  }

  function notify() {
    onStatus(status());
  }

  async function flush() {
    if (inFlight || !latest) {
      notify();
      return inFlight;
    }

    const snapshot = latest;
    latest = null;
    lastError = null;
    inFlight = Promise.resolve(write(snapshot)).then((ack) => {
      const revision = Number(ack?.acknowledgedRevision ?? snapshot.revision) || 0;
      acknowledgedRevision = revision;
      acknowledgedIdentity = getIdentity(snapshot) || ack?.identity || acknowledgedIdentity;
      return ack;
    }).catch((error) => {
      latest = latest || snapshot;
      lastError = error;
      throw error;
    }).finally(() => {
      inFlight = null;
      notify();
      if (latest && !lastError) void flush();
    });

    notify();
    return inFlight;
  }

  function enqueue(snapshot) {
    if (!snapshot) return Promise.resolve();
    const revision = Number(snapshot.revision) || 0;
    const identity = getIdentity(snapshot);
    if (identity && acknowledgedIdentity === identity && revision <= acknowledgedRevision && !lastError) {
      return inFlight || Promise.resolve();
    }
    if (!latest || revision >= (Number(latest.revision) || 0)) latest = snapshot;
    return flush();
  }

  function retry() {
    lastError = null;
    return flush();
  }

  function cancelPending() {
    latest = null;
    lastError = null;
    notify();
  }

  return { enqueue, retry, flush, cancelPending, getStatus: status };
}
