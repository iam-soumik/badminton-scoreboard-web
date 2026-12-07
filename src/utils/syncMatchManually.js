import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { loadFullState } from "../redux/gameSlice";
import { tournamentLiveDoc } from "./tournament";
import { confirmPrimaryPull, initializeTournamentAuthority } from "./primaryAuthority";
import { validatePullServerData } from "./pullStateValidation";

export async function pullLatestMatchState({ deviceId, tournamentId, dispatch, onHydrate }) {
  if (!deviceId || !tournamentId) throw new Error("A device and active tournament are required before Pull");
  const deviceRef = doc(db, "devices", deviceId);
  const matchRef = tournamentLiveDoc(tournamentId);
  const [deviceSnap, matchSnap] = await Promise.all([getDoc(deviceRef), getDoc(matchRef)]);
  if (deviceSnap.metadata.fromCache || matchSnap.metadata.fromCache) {
    throw new Error("Pull requires a fresh server response. Retry while connected.");
  }
  if (!deviceSnap.exists()) throw new Error("This device is not registered");
  const device = deviceSnap.data();
  if (device.mode !== "primary") throw new Error("Only the assigned Primary device can Pull the match state");

  let authority = matchSnap.data()?.authority;
  if (!authority) {
    await initializeTournamentAuthority({ deviceId, tournamentId });
    const refreshedDevice = await getDoc(deviceRef);
    if (refreshedDevice.metadata.fromCache) throw new Error("Pull requires a fresh server response. Retry while connected.");
    Object.assign(device, refreshedDevice.data());
    const refreshed = await getDoc(matchRef);
    if (refreshed.metadata.fromCache) throw new Error("Pull requires a fresh server response. Retry while connected.");
    authority = refreshed.data()?.authority;
  }
  if (!authority || authority.deviceId !== deviceId || Number(authority.epoch) !== Number(device.authorityEpoch)) {
    throw new Error("Primary authority changed. Refresh the device status and ask Admin to assign Primary again.");
  }

  const { serverGame, revision, hasLiveMatch } = validatePullServerData({
    serverData: matchSnap.exists() ? matchSnap.data() : null,
    tournamentId,
  });
  if (serverGame) {
    onHydrate?.(serverGame);
    dispatch(loadFullState(serverGame));
  }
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
