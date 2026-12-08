import { getAuth, connectAuthEmulator } from "firebase/auth";
import { app, usingEmulator, usingTestEmulator } from "./firebase";   // make sure your firebase.js exports app

export const auth = getAuth(app);
if (usingEmulator) connectAuthEmulator(auth, usingTestEmulator ? "http://127.0.0.1:19099" : "http://127.0.0.1:9099");