// src/firebase.js

import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBsxysJqVUaLcXJtCaWloI2QgdHnmgHg_E",
  authDomain: "badminton-tournament-nasibpur.firebaseapp.com",
  projectId: "badminton-tournament-nasibpur",
  storageBucket: "badminton-tournament-nasibpur.firebasestorage.app",
  messagingSenderId: "892926096864",
  appId: "1:892926096864:web:1ff78d81a39555b4b06785"
};

// Explicit opt-in, development-only. A demo project cannot accidentally write
// to the production project while manual authorization tests are running.
export const usingEmulator = import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";
// Dedicated ports/project for isolated browser acceptance, never production.
export const usingTestEmulator = usingEmulator && import.meta.env.VITE_USE_FIREBASE_TEST_EMULATOR === "true";
export const app = initializeApp(usingEmulator ? {
  apiKey: usingTestEmulator ? "demo-test-only" : "demo-local-only", authDomain: "localhost", projectId: usingTestEmulator ? "demo-badminton-security-tests" : "demo-badminton-security",
  appId: usingTestEmulator ? "demo-badminton-security-tests" : "demo-badminton-security",
} : firebaseConfig);

export const db = getFirestore(app);
if (usingEmulator) connectFirestoreEmulator(db, "127.0.0.1", usingTestEmulator ? 18080 : 8080);
