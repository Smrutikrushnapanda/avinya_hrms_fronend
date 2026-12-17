export function formatVerificationMethodLabel(method?: string | null): string {
  switch (method) {
    case "NATIVE_BIOMETRIC":
      return "Native Biometric";
    case "WEBAUTHN_USER_VERIFICATION":
      return "WebAuthn Passkey";
    case "SELFIE_ONLY":
      return "Selfie Only";
    case "NOT_REQUIRED":
      return "Not Required";
    default:
      return "-";
  }
}

export function formatVerificationStatusLabel(status?: string | null): string {
  switch (status) {
    case "VERIFIED":
      return "Verified";
    case "FALLBACK_SELFIE":
      return "Fallback";
    case "NOT_REQUIRED":
      return "Exempt";
    case "FAILED":
      return "Failed";
    default:
      return "";
  }
}

export function verificationStatusBadgeClass(status?: string | null): string {
  switch (status) {
    case "VERIFIED":
      return "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300";
    case "FALLBACK_SELFIE":
      return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300";
    case "NOT_REQUIRED":
      return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300";
    case "FAILED":
      return "bg-red-100 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300";
    default:
      return "bg-gray-100 text-gray-700 border-gray-200";
  }
}

export function formatFallbackReasonLabel(reason?: string | null): string {
  switch (reason) {
    case "BIOMETRIC_HARDWARE_UNAVAILABLE":
      return "Biometric hardware unavailable";
    case "BIOMETRICS_NOT_ENROLLED":
      return "Biometrics not enrolled on device";
    case "WEBAUTHN_UNSUPPORTED":
      return "WebAuthn unsupported on browser";
    case "WEBAUTHN_CREDENTIAL_NOT_REGISTERED":
      return "WebAuthn passkey not registered";
    case "STRONG_BIOMETRIC_UNAVAILABLE":
      return "Strong biometric hardware unavailable";
    case "POLICY_DISABLED":
      return "Biometric policy disabled";
    case "POLICY_EXCEPTION":
      return "Authorized policy exception";
    case "ADMIN_BYPASS":
      return "Admin bypass";
    default:
      return reason || "";
  }
}
