const encoder = new TextEncoder();

// Firestore's storage-size model: UTF-8 strings + 1, numeric values 8,
// maps include field names and overhead. Reserve extra space for document
// paths, authority, timestamps, and other metadata outside the payload.
export function estimateHistoryBytes(value) {
  if (value == null || typeof value === "boolean") return 1;
  if (typeof value === "number") return 8;
  if (typeof value === "string") return encoder.encode(value).length + 1;
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + estimateHistoryBytes(item), 0);
  if (typeof value === "object") return 32 + Object.entries(value).reduce((sum, [key, item]) => sum + estimateHistoryBytes(key) + estimateHistoryBytes(item), 0);
  return 0;
}

export function assertHistoryDocumentSize(payload) {
  const estimated = estimateHistoryBytes(payload);
  if (estimated > 900 * 1024) throw new Error("Match history exceeds the safe Firestore document size. The local history has been retained; contact Admin before retrying.");
  return estimated;
}
