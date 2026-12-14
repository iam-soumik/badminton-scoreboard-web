import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { adminAccountDirectoryUid } from "./deviceAccountIdentity.js";

// Execute the actual hook with controlled effect lifetimes and Firestore
// snapshots; no browser, Firebase credentials or external network required.
function fixture() {
  const state = [], effects = [], subscriptions = [];
  let stateIndex = 0, effectIndex = 0;
  const hooks = {
    useState(initial) {
      const i = stateIndex++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
    },
    useEffect(effect, deps) {
      const i = effectIndex++;
      const old = effects[i];
      if (old && deps.every((dep, index) => Object.is(dep, old.deps[index]))) return;
      old?.cleanup?.();
      effects[i] = { deps, cleanup: effect() };
    },
  };
  const { code } = transformSync(readFileSync(new URL("./useAdminAccounts.js", import.meta.url), "utf8"), { format: "cjs", loader: "js" });
  const module = { exports: {} };
  const firestore = {
    collection(db, path) { assert.equal(path, "appUsers"); return path; },
    onSnapshot(path, options, next, error) {
      assert.equal(path, "appUsers"); assert.deepEqual(options, { includeMetadataChanges: true });
      const listener = { next, error, closed: false };
      subscriptions.push(listener);
      return () => { listener.closed = true; };
    },
  };
  new Function("require", "module", "exports", code)(name => {
    if (name === "react") return hooks;
    if (name === "firebase/firestore") return firestore;
    if (name === "../firebase/firebase") return { db: {} };
    throw Error(`Unexpected dependency: ${name}`);
  }, module, module.exports);
  return { subscriptions, render(uid) { stateIndex = 0; effectIndex = 0; return module.exports.useAdminAccounts(uid); }, close() { effects.forEach(effect => effect.cleanup?.()); } };
}
const snapshot = (records, metadata = {}) => ({ metadata: { fromCache: false, hasPendingWrites: false, ...metadata }, docs: records.map(([id, data]) => ({ id, data: () => data })) });
const records = [["ref", { uid: "forged", displayName: "Referee", email: "ref@example.test", roles: ["referee"] }]];

test("one shared approved-account watch survives rerenders and reflects confirmed account changes", () => {
  const f = fixture();
  assert.equal(f.render("admin").verified, false);
  assert.equal(f.subscriptions.length, 1);
  const watch = f.subscriptions[0];
  watch.next(snapshot(records));
  assert.deepEqual(f.render("admin").accounts, [{ ...records[0][1], uid: "ref" }]);
  watch.next(snapshot([["ref", { displayName: "Updated", email: "updated@example.test", roles: ["viewer"] }]]));
  assert.equal(f.render("admin").accounts[0].email, "updated@example.test");
  assert.deepEqual(f.render("admin").accounts[0].roles, ["viewer"]);
  watch.next(snapshot([]));
  assert.deepEqual(f.render("admin").accounts, []);
  assert.equal(f.subscriptions.length, 1);
  f.close(); assert.equal(watch.closed, true);
});

test("cached and pending account snapshots cannot be treated as authoritative device identities", () => {
  const f = fixture(); f.render("admin");
  const watch = f.subscriptions[0];
  watch.next(snapshot(records, { fromCache: true }));
  assert.equal(f.render("admin").accounts, null);
  watch.next(snapshot(records)); assert.equal(f.render("admin").verified, true);
  watch.next(snapshot([["ref", { email: "pending@example.test" }]], { hasPendingWrites: true }));
  assert.equal(f.render("admin").verified, false);
  assert.equal(f.render("admin").accounts[0].email, "ref@example.test"); // last confirmed User Management data only
  watch.error({ code: "permission-denied" });
  assert.equal(f.render("admin").accounts, null);
  assert.equal(f.render("admin").error, "permission-denied");
  f.render("admin").retry();
  assert.equal(f.render("admin").verified, false);
  assert.equal(f.subscriptions.length, 2); assert.equal(watch.closed, true);
  f.close();
});

test("non-Admin and replaced account sessions never receive another Admin's directory data", () => {
  const f = fixture();
  const uidFor = roles => adminAccountDirectoryUid({ userId: "admin", permissions: roles }, "admin");
  for (const roles of [["referee"], ["viewer"], []]) assert.equal(f.render(uidFor(roles)).accounts, null);
  assert.equal(f.subscriptions.length, 0);
  f.render(uidFor(["admin"])); f.subscriptions[0].next(snapshot(records));
  assert.equal(f.render(uidFor(["admin"])).verified, true);
  assert.equal(f.render(uidFor(["referee"])).accounts, null);
  assert.equal(f.subscriptions[0].closed, true);
  f.subscriptions[0].next(snapshot(records)); // late event from revoked session
  assert.equal(f.render(null).accounts, null);
  assert.equal(f.render("admin").accounts, null);
  assert.equal(f.render("other-admin").accounts, null);
  assert.equal(f.subscriptions.length, 3);
  f.close();
});
