export function createResultPersistence({ write, remove, onStatus = () => {} }) {
  const savedKeys = new Set();
  const payloads = new Map();
  const savePromises = new Map();
  const deletePromises = new Map();
  let lastError = null;
  let lastKey = null;

  function notify(state) {
    onStatus({ state, error: lastError });
  }

  function save(key, payload) {
    if (!key) return Promise.reject(new Error("Cannot persist a result without a match identity"));
    lastKey = key;
    if (savedKeys.has(key)) return Promise.resolve({ state: "saved", deduplicated: true });
    if (savePromises.has(key)) return savePromises.get(key);

    lastError = null;
    payloads.set(key, payload);
    notify("syncing");
    const promise = Promise.resolve(write(payload)).then((ack) => {
      savedKeys.add(key);
      payloads.set(key, payload);
      notify("saved");
      return { state: "saved", ack };
    }).catch((error) => {
      lastError = error;
      notify("failed");
      throw error;
    }).finally(() => {
      if (savePromises.get(key) === promise) savePromises.delete(key);
    });
    savePromises.set(key, promise);
    return promise;
  }

  function retry() {
    const payload = payloads.get(lastKey);
    if (!payload || savedKeys.has(lastKey)) return Promise.reject(new Error("No failed result is available for retry"));
    return save(lastKey, payload);
  }

  function removeSaved(key) {
    if (!key) return Promise.reject(new Error("Cannot remove a result without a match identity"));
    if (deletePromises.has(key)) return deletePromises.get(key);
    lastError = null;
    notify("deleting");
    const promise = Promise.resolve(remove()).then((ack) => {
      savedKeys.delete(key);
      payloads.delete(key);
      notify("deleted");
      return { state: "deleted", ack };
    }).catch((error) => {
      lastError = error;
      notify("delete-failed");
      throw error;
    }).finally(() => {
      if (deletePromises.get(key) === promise) deletePromises.delete(key);
    });
    deletePromises.set(key, promise);
    return promise;
  }

  return { save, retry, removeSaved, getSavedKey: () => lastKey && savedKeys.has(lastKey) ? lastKey : null };
}
