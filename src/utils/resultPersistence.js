export function createResultPersistence({ write, remove, onStatus = () => {} }) {
  let savedKey = null;
  let savedPayload = null;
  let savePromise = null;
  let deletePromise = null;
  let lastError = null;
  let lastKey = null;

  function notify(state) {
    onStatus({ state, error: lastError });
  }

  function save(key, payload) {
    lastKey = key;
    if (savedKey === key) return Promise.resolve({ state: "saved", deduplicated: true });
    if (savePromise && savePromise.key === key) return savePromise.promise;

    lastError = null;
    savedPayload = payload;
    notify("syncing");
    const promise = Promise.resolve(write(payload)).then((ack) => {
      savedKey = key;
      savedPayload = payload;
      notify("saved");
      return { state: "saved", ack };
    }).catch((error) => {
      lastError = error;
      notify("failed");
      throw error;
    }).finally(() => {
      if (savePromise?.promise === promise) savePromise = null;
    });
    savePromise = { key, promise };
    return promise;
  }

  function retry() {
    if (!savedPayload) return Promise.reject(new Error("No failed result is available for retry"));
    return save(lastKey || savedKey, savedPayload);
  }

  function removeSaved(key) {
    if (deletePromise && deletePromise.key === key) return deletePromise.promise;
    lastError = null;
    notify("deleting");
    const promise = Promise.resolve(remove()).then((ack) => {
      if (savedKey === key) {
        savedKey = null;
        savedPayload = null;
      }
      notify("deleted");
      return { state: "deleted", ack };
    }).catch((error) => {
      lastError = error;
      notify("delete-failed");
      throw error;
    }).finally(() => {
      if (deletePromise?.promise === promise) deletePromise = null;
    });
    deletePromise = { key, promise };
    return promise;
  }

  return { save, retry, removeSaved, getSavedKey: () => savedKey };
}
