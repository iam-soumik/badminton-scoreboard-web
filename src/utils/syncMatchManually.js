import { doc, getDocFromServer } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { loadFullState, reset } from "../redux/gameSlice";
import { tournamentLiveDoc } from "./tournament";
import { confirmPrimaryPull, initializeTournamentAuthority } from "./primaryAuthority";
import { validatePullServerData } from "./pullStateValidation";

export async function pullLatestMatchState({ deviceId, tournamentId, dispatch, onHydrate }) {
  if (!deviceId || !tournamentId) throw new Error("A device and active tournament are required before Pull");
  const deviceRef = doc(db, "devices", deviceId);
  const matchRef = tournamentLiveDoc(tournamentId);
  let [deviceSnap, matchSnap] = await Promise.all([getDocFromServer(deviceRef), getDocFromServer(matchRef)]);
  const verified = snap => !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
  if (!verified(deviceSnap) || !verified(matchSnap)) {
    throw new Error("Pull requires a fresh server response. Retry while connected.");
  }
  if (!deviceSnap.exists()) throw new Error("This device is not registered");
  const device = deviceSnap.data();
  if (device.mode !== "primary") throw new Error("Only the assigned Primary device can Pull the match state");

  let authority = matchSnap.data()?.authority;
  if (!authority) {
    await initializeTournamentAuthority({ deviceId, tournamentId });
    [deviceSnap, matchSnap] = await Promise.all([getDocFromServer(deviceRef), getDocFromServer(matchRef)]);
    if (!verified(deviceSnap) || !verified(matchSnap)) throw new Error("Pull requires a fresh server response. Retry while connected.");
    Object.assign(device, deviceSnap.data());
    authority = matchSnap.data()?.authority;
  }
  if (device.mode !== "primary" || !authority || authority.deviceId !== deviceId || Number(authority.epoch) !== Number(device.authorityEpoch) ||
      (authority.tournamentId && authority.tournamentId !== tournamentId) || (device.authorityTournamentId && device.authorityTournamentId !== tournamentId)) {
    throw new Error("Primary authority changed. Refresh the device status and ask Admin to assign Primary again.");
  }

  const { serverGame, revision, hasLiveMatch } = validatePullServerData({
    serverData: matchSnap.exists() ? matchSnap.data() : null,
    tournamentId,
  });
  if (serverGame) {
    onHydrate?.(serverGame);
    dispatch(loadFullState(serverGame));
  } else dispatch(reset());
  return { hasLiveMatch, revision, authorityEpoch: Number(authority.epoch), game: serverGame || null };
}

export async function confirmLatestMatchState({ deviceId, tournamentId, authorityEpoch }) {
  return confirmPrimaryPull({ deviceId, tournamentId, authorityEpoch });
}

/** Compatibility entry point now performs a server Pull only. */
export async function manualTwoWaySync(deviceMode, deviceId, dispatch, tournamentId) {
  if (deviceMode !== "primary") {
    alert("Sync not allowed. Only the assigned Primary can Pull.");
    return;
  }
  await pullLatestMatchState({ deviceId, tournamentId, dispatch });
  alert("Latest match state pulled from the server.");
}
