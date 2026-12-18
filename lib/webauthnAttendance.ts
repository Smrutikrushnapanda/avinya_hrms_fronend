import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import {
  authorizeAttendanceFallback,
  getAttendanceVerificationStatus,
  getWebAuthnAuthOptions,
  getWebAuthnRegisterOptions,
  recoverWebAuthnCredentials,
  verifyWebAuthnAuth,
  verifyWebAuthnRegister,
} from "@/app/api/api";

export interface PwaBiometricPolicy {
  enableBiometricVerification: boolean;
  requireBiometricOnCheckin: boolean;
  requireBiometricOnCheckout: boolean;
  allowSelfieFallbackOnBiometricUnavailable: boolean;
}

// WebAuthn deliberately does not reliably distinguish an absent passkey from
// cancellation or timeout. Keep attendance blocked, but offer explicit recovery.
function isAmbiguousAuthenticationFailure(err: unknown): boolean {
  const error = err as { name?: string; code?: string; cause?: { name?: string } } | null;
  if (error?.code === "ERROR_CEREMONY_ABORTED" || error?.name === "AbortError") {
    return false;
  }
  return error?.name === "NotAllowedError" || error?.cause?.name === "NotAllowedError";
}

export interface WebAuthnPunchResult {
  status:
    | "not_required"
    | "needs_setup"
    | "verified"
    | "fallback_selfie"
    | "cancelled"
    | "failed"
    | "blocked";
  verificationProofToken?: string;
  fallbackProofToken?: string;
  verificationFallbackReason?: string;
  canRecoverCredential?: boolean;
  credentialRegisteredNeedsAuth?: boolean;
  message?: string;
}

export function getBrowserDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Mobile Browser";
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) {
    if (/Chrome/i.test(ua)) return "Chrome on Android";
    return "Android Browser";
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return /CriOS/i.test(ua) ? "Chrome on iOS" : "Safari on iOS";
  }
  return "Web Browser Passkey";
}

export async function checkWebAuthnCapabilities(): Promise<{
  secureContext: boolean;
  supported: boolean;
  platformAvailable: boolean;
}> {
  if (typeof window === "undefined") {
    return { secureContext: false, supported: false, platformAvailable: false };
  }
  const secureContext = Boolean(window.isSecureContext);
  const supported = secureContext && browserSupportsWebAuthn();
  let platformAvailable = false;
  if (supported) {
    try {
      platformAvailable = await platformAuthenticatorIsAvailable();
    } catch {
      platformAvailable = false;
    }
  }
  return { secureContext, supported, platformAvailable };
}

export function isWebAuthnRequiredForAction(
  policy: PwaBiometricPolicy,
  action: "check-in" | "check-out"
): boolean {
  if (!policy.enableBiometricVerification) return false;
  return action === "check-in"
    ? policy.requireBiometricOnCheckin
    : policy.requireBiometricOnCheckout;
}

function isUserCancelOrNotAllowed(err: unknown): boolean {
  if (err instanceof WebAuthnError) {
    return (
      err.code === "ERROR_CEREMONY_ABORTED" ||
      err.name === "NotAllowedError" ||
      err.name === "AbortError"
    );
  }
  const name = (err as { name?: string } | null)?.name;
  return name === "NotAllowedError" || name === "AbortError";
}

function validateWebAuthnRpIdForCurrentHost(rpId?: string): string | null {
  if (!rpId || typeof window === "undefined") {
    return "WebAuthn Relying Party ID is missing.";
  }
  const normalizedRp = rpId.toLowerCase();
  if (
    normalizedRp === "vercel.app" ||
    normalizedRp === "duckdns.org" ||
    normalizedRp === "netlify.app"
  ) {
    return `Invalid shared domain RP ID (${rpId}).`;
  }
  const hostname = window.location.hostname.toLowerCase();
  if (hostname !== normalizedRp && !hostname.endsWith(`.${normalizedRp}`)) {
    return `Passkey domain (${rpId}) does not match current PWA hostname (${hostname}).`;
  }
  return null;
}

export type PreparedPasskeyRegistration = {
  challengeId: string;
  options: Parameters<typeof startRegistration>[0]["optionsJSON"];
};

export async function registerPwaWebAuthnCredential(prefetchedRegistration?: PreparedPasskeyRegistration): Promise<{
  ok: boolean;
  credential?: {
    id: string;
    credentialId: string;
    deviceLabel: string;
    createdAt: string;
  };
  cancelled?: boolean;
  message?: string;
}> {
  // A prepared ceremony can start directly from the user's explicit Create
  // Passkey click, without a network request or capability await first.
  const caps = prefetchedRegistration
    ? { secureContext: typeof window !== "undefined" && window.isSecureContext, supported: browserSupportsWebAuthn(), platformAvailable: true }
    : await checkWebAuthnCapabilities();
  if (!caps.secureContext) {
    return {
      ok: false,
      message: "Device passkey registration requires a secure HTTPS connection.",
    };
  }
  if (!caps.supported || !caps.platformAvailable) {
    return {
      ok: false,
      message:
        "This browser or device does not support a built-in platform authenticator.",
    };
  }

  try {
    const deviceLabel = getBrowserDeviceLabel();
    let challengeId = prefetchedRegistration?.challengeId;
    let options = prefetchedRegistration?.options;

    if (!challengeId || !options) {
      const optRes = await getWebAuthnRegisterOptions(deviceLabel);
      challengeId = optRes.data?.challengeId;
      options = optRes.data?.options;
    }

    if (!challengeId || !options) {
      return {
        ok: false,
        message: "Unable to obtain WebAuthn registration challenge from server.",
      };
    }

    const rpError = validateWebAuthnRpIdForCurrentHost(options.rp?.id);
    if (rpError) {
      return { ok: false, message: rpError };
    }

    const sanitizedRegistrationOptions: Parameters<typeof startRegistration>[0]["optionsJSON"] = {
      ...options,
      authenticatorSelection: {
        ...options.authenticatorSelection,
        authenticatorAttachment: "platform",
        residentKey: "required",
        requireResidentKey: true,
        userVerification: "required",
      },
      excludeCredentials: options.excludeCredentials?.map((cred) => ({
        ...cred,
        transports: ["internal"],
      })),
      hints: options.hints?.length ? options.hints : ["client-device"],
    };

    const registrationResponse = await startRegistration({
      optionsJSON: sanitizedRegistrationOptions,
    });
    const verifyRes = await verifyWebAuthnRegister({
      challengeId,
      response: registrationResponse,
      deviceLabel,
    });

    if (!verifyRes.data?.verified || !verifyRes.data?.credential?.id) {
      return { ok: false, message: "The server did not confirm passkey registration. Please retry." };
    }

    return {
      ok: true,
      credential: verifyRes.data?.credential,
    };
  } catch (err: unknown) {
    const webAuthnErr = err as {
      code?: string;
      name?: string;
      message?: string;
      response?: { data?: { message?: string } };
    };
    if (isUserCancelOrNotAllowed(err)) {
      return {
        ok: false,
        cancelled: true,
        message:
          "Passkey registration was cancelled or timed out. Attendance was not submitted.",
      };
    }
    if (err instanceof WebAuthnError && err.name === "InvalidStateError") {
      return {
        ok: false,
        message: "This device passkey is already registered.",
      };
    }
    return {
      ok: false,
      message:
        webAuthnErr?.response?.data?.message ||
        webAuthnErr?.message ||
        "Failed to register device passkey.",
    };
  }
}

async function performWebAuthnAuthentication(
  action: "check-in" | "check-out",
  prefetched?: {
    challengeId: string;
    options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
  }
): Promise<WebAuthnPunchResult> {
  try {
    let challengeId = prefetched?.challengeId;
    let options = prefetched?.options;

    if (!challengeId || !options) {
      const optRes = await getWebAuthnAuthOptions(action);
      if (!optRes.data?.hasRegisteredCredential || !optRes.data?.options) {
        return {
          status: "needs_setup",
          message: "Set up a passkey for this device before marking attendance.",
        };
      }
      challengeId = optRes.data.challengeId;
      options = optRes.data.options;
    }

    const rpError = validateWebAuthnRpIdForCurrentHost(options!.rpId);
    if (rpError) {
      return { status: "blocked", message: rpError };
    }

    const localOnlyAuthOptions: Parameters<typeof startAuthentication>[0]["optionsJSON"] = {
      ...options!,
      userVerification: "required",
      // Prefer a local authenticator. These are browser hints, not a guarantee
      // that a matching credential is available on the current device.
      allowCredentials: options!.allowCredentials?.map((cred) => ({
        ...cred,
        transports: ["internal"],
      })),
      hints: options!.hints?.length ? options!.hints : ["client-device"],
    };

    const assertionResponse = await startAuthentication({
      optionsJSON: localOnlyAuthOptions,
    });

    const verifyRes = await verifyWebAuthnAuth({
      challengeId: challengeId!,
      response: assertionResponse,
    });

    if (!verifyRes.data?.verified || !verifyRes.data?.verificationProofToken) {
      return { status: "failed", message: "The server did not issue a valid attendance verification proof. Please retry." };
    }

    return {
      status: "verified",
      verificationProofToken: verifyRes.data?.verificationProofToken,
    };
  } catch (err: unknown) {
    const webAuthnErr = err as {
      name?: string;
      message?: string;
      response?: { status?: number; data?: { message?: string } };
    };

    // Safari reports missing local credentials through NotAllowedError too.
    // Do not silently register, revoke or bypass a credential on this error.
    // Offer Retry / password-protected setup / Cancel instead.
    if (isAmbiguousAuthenticationFailure(err)) {
      return {
        status: "failed",
        canRecoverCredential: true,
        message: "Device verification did not complete. Retry, or set up a passkey on this device if no matching passkey is available. Attendance was not submitted.",
      };
    }
    if (isUserCancelOrNotAllowed(err)) {
      return {
        status: "cancelled",
        canRecoverCredential: false,
        message:
          "Device verification was cancelled or did not complete. Attendance was not submitted.",
      };
    }

    if (err instanceof WebAuthnError && err.name === "SecurityError") {
      return {
        status: "blocked",
        message:
          "WebAuthn origin/HTTPS validation failed. Please open Avinya HRMS from its secure domain.",
      };
    }

    const status = webAuthnErr?.response?.status;
    if (status === 401 || status === 403 || status === 400) {
      return {
        status: "failed",
        canRecoverCredential: true,
        message:
          webAuthnErr?.response?.data?.message ||
          "Server-side WebAuthn verification failed. Please try again.",
      };
    }

    return {
      status: "failed",
      canRecoverCredential: true,
      message:
        webAuthnErr?.response?.data?.message ||
        webAuthnErr?.message ||
        "Device verification failed. Please try again.",
    };
  }
}

export async function verifyPwaWebAuthnForAttendance(params: {
  action: "check-in" | "check-out";
  policy: PwaBiometricPolicy;
}): Promise<WebAuthnPunchResult> {
  const { action } = params;

  let effectivePolicy: PwaBiometricPolicy = params.policy;
  let hasActiveCredential: boolean | null = null;
  let hasActiveException = false;

  try {
    const statusRes = await getAttendanceVerificationStatus();
    if (statusRes.data?.policy) {
      effectivePolicy = statusRes.data.policy as PwaBiometricPolicy;
    }
    hasActiveCredential = Boolean(statusRes.data?.webauthn?.hasActiveCredential);
    hasActiveException = Boolean(statusRes.data?.exception);
  } catch (err: unknown) {
    const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
    return {
      status: "failed",
      message:
        apiErr?.response?.data?.message ||
        "Unable to verify attendance verification policy. Please try again.",
    };
  }

  if (!isWebAuthnRequiredForAction(effectivePolicy, action)) {
    return { status: "not_required" };
  }

  if (hasActiveException) {
    try {
      const fbRes = await authorizeAttendanceFallback({
        action,
        source: "PWA",
        reason: "HR_AUTHORIZED_EXCEPTION",
      });
      return {
        status: "fallback_selfie",
        fallbackProofToken: fbRes.data?.fallbackProofToken || undefined,
        verificationFallbackReason:
          fbRes.data?.fallbackReason || "HR_AUTHORIZED_EXCEPTION",
        message:
          "HR exception authorized. Continuing with selfie verification.",
      };
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      return {
        status: "blocked",
        message:
          apiErr?.response?.data?.message ||
          "Unable to apply HR exception for attendance.",
      };
    }
  }

  const caps = await checkWebAuthnCapabilities();
  if (!caps.supported || !caps.platformAvailable) {
    try {
      const fbRes = await authorizeAttendanceFallback({
        action,
        source: "PWA",
        reason: !caps.supported
          ? "WEBAUTHN_UNSUPPORTED"
          : "BIOMETRIC_HARDWARE_UNAVAILABLE",
        capabilitySnapshot: {
          secureContext: caps.secureContext,
          isWebAuthnSupported: caps.supported,
          isPlatformAuthenticatorAvailable: caps.platformAvailable,
        },
      });
      return {
        status: "fallback_selfie",
        fallbackProofToken: fbRes.data?.fallbackProofToken || undefined,
        verificationFallbackReason:
          fbRes.data?.fallbackReason || "WEBAUTHN_UNSUPPORTED",
        message: !caps.secureContext
          ? "HTTPS is required for WebAuthn; continuing with selfie verification."
          : "Built-in passkey support is unavailable on this browser; continuing with selfie verification.",
      };
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      return {
        status: "blocked",
        message:
          apiErr?.response?.data?.message ||
          (!caps.secureContext
            ? "WebAuthn requires HTTPS. Please access Avinya HRMS over HTTPS to punch attendance."
            : "Your organization requires WebAuthn passkey verification, which could not be verified on this browser."),
      };
    }
  }

  if (hasActiveCredential === false) {
    return { status: "needs_setup" };
  }

  // Fetch fresh, action-bound options inside the error-handling boundary.
  return performWebAuthnAuthentication(action);
}

export async function completeMandatoryPasskeySetupAndAuth(
  action: "check-in" | "check-out",
  registration?: PreparedPasskeyRegistration,
): Promise<WebAuthnPunchResult> {
  const regResult = await registerPwaWebAuthnCredential(registration);
  if (!regResult.ok) {
    return {
      status: regResult.cancelled ? "cancelled" : "failed",
      canRecoverCredential: false,
      message:
        regResult.message ||
        "Passkey setup did not complete. Attendance cannot continue without setting up your passkey.",
    };
  }

  const freshAuthResult = await performWebAuthnAuthentication(action);
  if (freshAuthResult.status === "verified") {
    return freshAuthResult;
  }
  return {
    ...freshAuthResult,
    credentialRegisteredNeedsAuth: true,
    canRecoverCredential: false,
    message:
      "Passkey registered! Tap Punch again to complete device verification and open the camera.",
  };
}

export async function preparePwaPasskeyRecovery(currentPassword: string): Promise<{
  registration?: PreparedPasskeyRegistration;
  message?: string;
}> {
  try {
    const recoverRes = await recoverWebAuthnCredentials({
      currentPassword: currentPassword.trim(),
      reason: "CREDENTIAL_UNAVAILABLE_ON_DEVICE",
    });
    const { challengeId, options } = recoverRes.data || {};
    if (!recoverRes.data?.recovered || !challengeId || !options) {
      return {
        message: "Unable to initiate passkey re-registration.",
      };
    }
    const rpError = validateWebAuthnRpIdForCurrentHost(options.rp?.id);
    if (rpError) return { message: rpError };
    return { registration: { challengeId, options } };
  } catch (err: unknown) {
    const apiErr = err as { response?: { data?: { message?: string } }; message?: string };
    const serverMessage = apiErr?.response?.data?.message;
    return {
      message:
        serverMessage === "Incorrect account password"
          ? "Incorrect Avinya HRMS login password. Enter the password you use to sign in to HRMS."
          : serverMessage ||
        apiErr?.message ||
        "Unable to verify your Avinya HRMS login password. Please try again.",
    };
  }
}
