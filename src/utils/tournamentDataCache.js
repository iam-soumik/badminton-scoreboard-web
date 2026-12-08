// A single in-memory, tournament-scoped cache. Firestore listeners are leased
// by active consumers, not by individual Prematch mounts or scoring events.
export const ALL_TOURNAMENT_DATA = Object.freeze(["teams", "matches", "results"]);
export const TEAM_DATA = Object.freeze(["teams"]);
const EMPTY_RECORDS = Object.freeze([]);
const EMPTY_DATASET = Object.freeze({ records: EMPTY_RECORDS, status: "not-loaded", error: "" });
const EMPTY = Object.freeze(Object.fromEntries(ALL_TOURNAMENT_DATA.map(kind => [kind, EMPTY_DATASET])));

// Never retain full rally/Undo histories in the eligibility cache. Historical
// views continue loading complete results independently when requested.
export function compactResult(record) {
  const keys = ["id", "matchId", "tournamentMatchId", "resultDocumentId", "matchLabel", "round", "winnerTeamId", "winnerTeamName", "winner", "teamAId", "teamBId"];
  return Object.fromEntries(keys.filter(key => record[key] !== undefined).map(key => [key, record[key]]));
}

export function tournamentDataReady(data, kinds = ALL_TOURNAMENT_DATA) {
  return kinds.every(kind => data[kind].status === "ready");
}

function matchesExpectation(records, id, expected) {
  const record = records.find(item => item.id === id);
  return expected === null ? !record : Boolean(record && Object.entries(expected).every(([key, value]) => JSON.stringify(record[key]) === JSON.stringify(value)));
}

export function createTournamentDataCache({ listen, maxInactive = 2 }) {
  const entries = new Map(), subscribers = new Set();
  let clock = 0;
  const notify = () => subscribers.forEach(callback => callback());
  const entryFor = id => {
    if (!entries.has(id)) entries.set(id, { id, data: EMPTY, slots: new Map(), touched: ++clock });
    const entry = entries.get(id);
    entry.touched = ++clock;
    return entry;
  };
  const slotFor = (entry, kind) => {
    if (!entry.slots.has(kind)) entry.slots.set(kind, { leases: 0, generation: 0, stop: null, awaiting: false, expectations: new Map() });
    return entry.slots.get(kind);
  };
  function publish(entry, kind, next) {
    entry.data = { ...entry.data, [kind]: next };
    notify();
  }
  function stop(slot) { slot.generation++; slot.stop?.(); slot.stop = null; slot.awaiting = false; }
  function evict() {
    const inactive = [...entries.values()].filter(entry => [...entry.slots.values()].every(slot => !slot.leases)).sort((a, b) => b.touched - a.touched);
    for (const entry of inactive.slice(maxInactive)) entries.delete(entry.id);
  }
  function start(entry, kind, slot) {
    stop(slot);
    const generation = slot.generation;
    // A newly registered listener starts after these acknowledgements. Its
    // first server snapshot is authoritative, including any intervening edits.
    const previouslyAcknowledged = new Map(slot.expectations);
    slot.awaiting = true;
    const prior = entry.data[kind];
    publish(entry, kind, { ...prior, status: prior.status === "not-loaded" ? "loading" : "refreshing", error: "" });
    const data = ({ records, verified }) => {
      if (slot.generation !== generation || !slot.leases) return;
      const current = entry.data[kind];
      if (!verified) {
        // Retain last acknowledged records rather than replacing them with
        // pending local edits or a potentially incomplete SDK cache.
        const retained = current.records.length || current.status !== "loading" ? current.records : records;
        publish(entry, kind, { records: retained, status: "stale", error: "Waiting for server-confirmed data." });
        return;
      }
      slot.awaiting = false;
      for (const [id, expected] of previouslyAcknowledged) {
        if (slot.expectations.get(id) === expected) slot.expectations.delete(id);
      }
      previouslyAcknowledged.clear();
      for (const [id, expected] of slot.expectations) if (matchesExpectation(records, id, expected)) slot.expectations.delete(id);
      publish(entry, kind, { records, status: slot.expectations.size ? "stale" : "ready", error: slot.expectations.size ? "Waiting for acknowledged changes to appear." : "" });
    };
    const error = err => {
      if (slot.generation !== generation || !slot.leases) return;
      slot.awaiting = false;
      publish(entry, kind, { ...entry.data[kind], status: "failed", error: err?.message || `Unable to load ${kind}.` });
    };
    try { slot.stop = listen(entry.id, kind, data, error); } catch (err) { error(err); }
  }
  function acquire(id, kinds = ALL_TOURNAMENT_DATA) {
    if (!id) return () => {};
    const entry = entryFor(id);
    for (const kind of kinds) {
      const slot = slotFor(entry, kind);
      if (++slot.leases === 1) start(entry, kind, slot);
    }
    evict();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      for (const kind of kinds) {
        const slot = slotFor(entry, kind);
        if (--slot.leases === 0) {
          stop(slot);
          publish(entry, kind, { ...entry.data[kind], status: "stale", error: "Freshness must be verified when reopened." });
        }
      }
      entry.touched = ++clock;
      evict();
    };
  }
  function refresh(id, kinds = ALL_TOURNAMENT_DATA) {
    const entry = entries.get(id);
    if (!entry) return;
    for (const kind of kinds) {
      const slot = slotFor(entry, kind);
      // Concurrent refreshes reuse the in-flight listener validation. Firestore
      // normally revalidates on reconnect itself, with no timer or polling.
      if (slot.leases && !slot.awaiting) start(entry, kind, slot);
    }
  }
  function expect(id, kind, recordId, expected) {
    if (!id || !recordId) return;
    const entry = entryFor(id), slot = slotFor(entry, kind), current = entry.data[kind];
    if (current.status === "ready" && matchesExpectation(current.records, recordId, expected)) {
      slot.expectations.delete(recordId);
      return;
    }
    // A write acknowledgement can precede its realtime callback. Do not
    // allow progression from a pre-acknowledgement collection snapshot.
    slot.expectations.set(recordId, expected);
    publish(entry, kind, { ...current, status: "stale", error: "Waiting for acknowledged changes to appear." });
    evict();
  }
  return { acquire, refresh, expect, read: id => entries.get(id)?.data || EMPTY, subscribe: callback => { subscribers.add(callback); return () => subscribers.delete(callback); }, size: () => entries.size };
}
