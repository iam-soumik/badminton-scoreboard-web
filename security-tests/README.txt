# Local Firestore security tests

Run npm run test:rules with Firebase CLI and a supported Java JDK installed.
The dedicated suite uses the Firebase Web SDK and emulator-only mock user
tokens; no new packages or Firebase project credentials are necessary.
The project must be demo-badminton-security and the emulator must bind to
localhost. This is not part of the ordinary node --test run.
