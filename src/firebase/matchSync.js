import { db } from "./firebase";
import { auth } from "./auth";
import { writeMatchState } from "./liveStateWriter.js";

export function pushMatchState(game, deviceId, tournamentId = game?.tournamentId, expectedEpoch, recoveryGuard) {
  return writeMatchState({ db, auth }, game, deviceId, tournamentId, expectedEpoch, recoveryGuard);
}
