import test from "node:test";
import assert from "node:assert/strict";
import { isExistingResultAcknowledged } from "./resultAcknowledgement.js";
import { getPrimaryPullStage } from "./pullStage.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { subscribeToLiveMatch } from "./liveMatchListener.js";

test("an existing server result restores acknowledgement without a rewrite", () => {
  assert.equal(isExistingResultAcknowledged({
    exists: true,
    fromCache: false,
    data: { resultDocumentId: "match-1" },
    resultDocumentId: "match-1",
    documentId: "match-1",
  }), true);
  assert.equal(isExistingResultAcknowledged({
    exists: true,
    fromCache: true,
    data: { resultDocumentId: "match-1" },
    resultDocumentId: "match-1",
    documentId: "match-1",
  }), false);
});

test("missing result acknowledgement remains recoverable without automatic retry loops", () => {
  assert.equal(isExistingResultAcknowledged({
    exists: false,
    fromCache: false,
    data: undefined,
    resultDocumentId: "match-1",
    documentId: "match-1",
  }), false);
});

test("Pull banner exposes only the current restoration stage", () => {
  assert.equal(getPrimaryPullStage({ primaryAssignmentPending: true, pullDetails: null }), "pull");
  assert.equal(getPrimaryPullStage({ primaryAssignmentPending: true, pullDetails: { hasLiveMatch: true } }), "confirm");
  assert.equal(getPrimaryPullStage({ primaryAssignmentPending: false, pullDetails: { hasLiveMatch: true } }), "ready");
});

for (const matchStatus of ["live", "finished"]) {
  test(`confirmation of a restored ${matchStatus} match does not republish unchanged state`, async () => {
    let writes = 0;
    const restored = {
      revision: 15,
      tournamentMatchNumber: 1,
      prematch: { matchLabel: "QF1" },
      matchStatus,
    };
    const sync = createLatestStateSync({
      write: async () => {
        writes += 1;
        return { acknowledgedRevision: restored.revision };
      },
    });
    await sync.enqueue(restored);
    await sync.enqueue({ ...restored });
    assert.equal(writes, 1);
  });
}

test("a rejected stale-authority write remains failed until an explicit retry", async () => {
  let attempts = 0;
  const sync = createLatestStateSync({
    write: async () => {
      attempts += 1;
      throw new Error("obsolete-authority-epoch");
    },
  });
  await assert.rejects(sync.enqueue({ revision: 3, tournamentMatchNumber: 1, prematch: { matchLabel: "QF1" } }));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(attempts, 1);
});

test("live match listener cleanup is idempotent", () => {
  let subscriptions = 0;
  let cleanups = 0;
  const unsubscribe = subscribeToLiveMatch({
    subscribe: (_ref, options, onData, onError) => {
      subscriptions += 1;
      assert.equal(options.includeMetadataChanges, true);
      assert.equal(typeof onData, "function");
      assert.equal(typeof onError, "function");
      return () => { cleanups += 1; };
    },
    ref: { id: "live" },
    onData: () => {},
    onError: () => {},
  });
  unsubscribe();
  unsubscribe();
  assert.equal(subscriptions, 1);
  assert.equal(cleanups, 1);
});
