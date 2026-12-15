import { canonical, listRecoveryRecords, matchIdentity, recoveryKey, stateToken, unresolved, RECOVERY_SCHEMA } from "./durableRecovery.js";

export async function verifyLocalRetirement(scope, read = listRecoveryRecords) {
  if (!scope?.projectId || !scope.userId || !scope.deviceId) throw new Error("Recovery scope cannot be verified.");
  const records = await read(scope, { strictScope: true });
  for (const record of records) {
    if (record.schema !== RECOVERY_SCHEMA || record.scope?.projectId !== scope.projectId ||
        record.scope?.userId !== scope.userId || record.scope?.deviceId !== scope.deviceId ||
        record.key !== recoveryKey(record.scope) || canonical(record.identity) !== canonical(matchIdentity(record.game)) ||
        unresolved(record) || record.inFlight || !record.game || stateToken(record.game) !== record.baseline) {
      throw new Error("Unresolved or unverified local recovery exists. Open Local Recovery and reconcile it before retiring; no records were discarded.");
    }
  }
  return true;
}
