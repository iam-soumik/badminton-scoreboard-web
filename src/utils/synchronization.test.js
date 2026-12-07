import test from "node:test";
import assert from "node:assert/strict";
import { createLatestStateSync } from "./latestStateSync.js";
import { createResultPersistence } from "./resultPersistence.js";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const state = (revision, match = "QF1") => ({
  revision,
  tournamentMatchNumber: match === "QF1" ? 1 : 2,
  prematch: { matchLabel: match },
});

test("latest-state sync acknowledges a successful write", async () => {
  const statuses = [];
  const sync = createLatestStateSync({
    write: async value => ({ acknowledgedRevision: value.revision }),
    onStatus: value => statuses.push(value.state),
  });

  await sync.enqueue(state(1));
  assert.equal(sync.getStatus().acknowledgedRevision, 1);
  assert.equal(statuses.at(-1), "synced");
});

test("rapid updates retain only the latest pending snapshot", async () => {
  const first = deferred();
  const writes = [];
  const sync = createLatestStateSync({
    write: value => {
      writes.push(value.revision);
      return writes.length === 1 ? first.promise : Promise.resolve({ acknowledgedRevision: value.revision });
    },
  });

  const firstWrite = sync.enqueue(state(1));
  sync.enqueue(state(2));
  sync.enqueue(state(3));
  first.resolve({ acknowledgedRevision: 1 });
  await firstWrite;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(writes, [1, 3]);
});

test("failed writes remain retryable without an uncontrolled timer", async () => {
  let attempts = 0;
  const sync = createLatestStateSync({
    write: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return { acknowledgedRevision: 2 };
    },
  });

  await assert.rejects(sync.enqueue(state(2)));
  assert.equal(sync.getStatus().state, "failed");
  await sync.retry();
  assert.equal(attempts, 2);
  assert.equal(sync.getStatus().state, "synced");
});

test("a newer match identity is not blocked by an older revision", async () => {
  const writes = [];
  const sync = createLatestStateSync({
    write: async value => {
      writes.push(value);
      return { acknowledgedRevision: value.revision };
    },
  });

  await sync.enqueue(state(99, "QF1"));
  await sync.enqueue(state(1, "SF1"));
  assert.deepEqual(writes.map(value => value.prematch.matchLabel), ["QF1", "SF1"]);
});

test("a new match identity can start with a reset revision", async () => {
  const writes = [];
  const sync = createLatestStateSync({
    write: async value => {
      writes.push(value);
      return { acknowledgedRevision: value.revision };
    },
  });
  await sync.enqueue({ revision: 18, tournamentMatchNumber: 4, prematch: { tournamentMatchId: "qf1" } });
  await sync.enqueue({ revision: 1, tournamentMatchNumber: 5, prematch: { tournamentMatchId: "qf2" } });
  assert.deepEqual(writes.map(value => value.prematch.tournamentMatchId), ["qf1", "qf2"]);
});

test("an identical acknowledged snapshot does not trigger another write", async () => {
  let writes = 0;
  const sync = createLatestStateSync({
    write: async value => {
      writes += 1;
      return { acknowledgedRevision: value.revision };
    },
  });
  await sync.enqueue(state(4));
  await sync.enqueue(state(4));
  assert.equal(writes, 1);
});

test("canceling pending state prevents an obsolete handover retry", async () => {
  const first = deferred();
  let writes = 0;
  const sync = createLatestStateSync({
    write: value => {
      writes += 1;
      return writes === 1 ? first.promise : Promise.resolve({ acknowledgedRevision: value.revision });
    },
  });
  const pending = sync.enqueue(state(1));
  sync.enqueue(state(2));
  sync.cancelPending();
  first.resolve({ acknowledgedRevision: 1 });
  await pending;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(writes, 1);
});

test("result persistence acknowledges, deduplicates, and retries failed saves", async () => {
  let attempts = 0;
  const persistence = createResultPersistence({
    write: async payload => {
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return payload;
    },
    remove: async () => true,
  });

  await assert.rejects(persistence.save("match-1", { matchId: "match-1" }));
  await persistence.retry();
  await persistence.save("match-1", { matchId: "match-1" });
  assert.equal(attempts, 2);
});

test("result persistence coordinates deletion and re-completion", async () => {
  const operations = [];
  const persistence = createResultPersistence({
    write: async payload => { operations.push(`save:${payload.matchId}`); return true; },
    remove: async () => { operations.push("delete"); return true; },
  });

  await persistence.save("match-1", { matchId: "match-1" });
  await persistence.removeSaved("match-1");
  await persistence.save("match-1", { matchId: "match-1" });
  assert.deepEqual(operations, ["save:match-1", "delete", "save:match-1"]);
});

test("result persistence keeps delayed match acknowledgements independent", async () => {
  const resolvers = new Map();
  const persistence = createResultPersistence({
    write: payload => new Promise(resolve => resolvers.set(payload.matchId, () => resolve(payload))),
    remove: async () => true,
  });
  const first = persistence.save("match-a", { matchId: "match-a" });
  const second = persistence.save("match-b", { matchId: "match-b" });
  resolvers.get("match-b")();
  await second;
  resolvers.get("match-a")();
  await first;
  assert.equal(persistence.getSavedKey(), "match-b");
});
