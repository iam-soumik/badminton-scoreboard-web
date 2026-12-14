import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile, validatePassword } from "firebase/auth";
import { validateRegistration } from "../utils/accountPolicy.js";

export async function registerAccount(auth, fields) {
  const problem = validateRegistration(fields);
  if (problem) throw new Error(problem);
  try {
    if (!(await validatePassword(auth, fields.password)).isValid) throw new Error("Password does not meet the configured Firebase password policy.");
  } catch (error) {
    // The local Auth emulator does not implement GetPasswordPolicy. Keep the
    // minimum-length check and let its account creation endpoint enforce policy.
    // Never treat a production policy lookup error as an acceptable password.
    if (!auth.emulatorConfig || error.code !== "auth/identitytoolkit.getpasswordpolicy-is-not-implemented-in-the-auth-emulator.") throw error;
  }
  const { user } = await createUserWithEmailAndPassword(auth, fields.email.trim(), fields.password);
  await updateProfile(user, { displayName: fields.name.trim() });
  await sendEmailVerification(user);
  return user;
}
