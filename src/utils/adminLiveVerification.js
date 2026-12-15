// One-shot, scoped server verification. Superseded and closed requests may
// finish but cannot publish stale state or authorize actions.
export function createAdminLiveVerifier({ read, publish, now = Date.now }) {
  let generation = 0;
  async function verify(tournamentId) {
    const request = ++generation;
    publish({ tournamentId, status: "loading" });
    try {
      const snap = await read(tournamentId);
      if (request !== generation) return null;
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) throw new Error("Match state is not server confirmed.");
      const data = snap.data() || {};
      if (data.tournamentId && data.tournamentId !== tournamentId) throw new Error("Wrong tournament state.");
      const result = { tournamentId, data, verified: true, status: "ready", verifiedAt: now() };
      publish(result);
      return result;
    } catch (error) {
      if (request === generation) publish({ tournamentId, status: "error", code: error.code || "error" });
      return null;
    }
  }
  return { verify, cancel() { generation++; } };
}

// Changes to heartbeat, nickname, or rally data must not trigger a read.
export function adminAuthoritySignature(devices) {
  return JSON.stringify(devices.map(d => [d.id, d.mode, d.authorityEpoch, d.authorityTournamentId]).sort((a,b) => a[0].localeCompare(b[0])));
}

export function audioAssignmentRevision(assignment) { return Number(assignment?.revision) || 0; }
