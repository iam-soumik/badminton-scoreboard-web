// The public Auth endpoint must not reveal whether an address has an account.
export async function requestPasswordReset(auth, email, send) {
  const address = email.trim();
  const invalid = "Enter a valid email address.";
  if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return { severity: "error", text: invalid, field: "email" };
  }
  try {
    await send(auth, address);
  } catch (error) {
    switch (error?.code) {
      case "auth/user-not-found":
      case "auth/user-disabled":
      case "auth/invalid-credential":
        break;
      case "auth/invalid-email":
        return { severity: "error", text: invalid, field: "email" };
      case "auth/network-request-failed":
        return { severity: "error", text: "Connection failed. Check your network and try again." };
      case "auth/too-many-requests":
        return { severity: "error", text: "Too many requests. Please try later." };
      default:
        return { severity: "error", text: "Unable to request a reset email. Please try again." };
    }
  }
  return { severity: "success", text: "If this email can receive a reset link, Firebase will send password reset instructions." };
}

export function verifiedResetAddress(user, current, permissions) {
  if (!permissions?.approved || !user?.uid || current?.uid !== user.uid ||
      !user.emailVerified || !current.emailVerified || current.email !== user.email) return "";
  return current.email?.trim() || "";
}
