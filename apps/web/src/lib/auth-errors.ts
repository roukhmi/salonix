import type { FormErrorKey } from "@/lib/form-result";

export interface AuthErrorLike {
  code?: string | null;
  status?: number | null;
}

const RATE_LIMIT_CODES = new Set([
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "over_sms_send_rate_limit",
]);

/** Sign-up errors that must look exactly like a success (no account enumeration). */
const NEUTRAL_SIGN_UP_CODES = new Set(["user_already_exists", "email_exists"]);

export function isRateLimited(error: AuthErrorLike): boolean {
  return error.status === 429 || RATE_LIMIT_CODES.has(error.code ?? "");
}

/** Whether a sign-up error should be reported with the neutral "check your inbox" message. */
export function isNeutralSignUpError(error: AuthErrorLike): boolean {
  return NEUTRAL_SIGN_UP_CODES.has(error.code ?? "");
}

/**
 * Translatable form error for a Supabase Auth error. Unknown errors map to `generic`, never to
 * the raw server message.
 */
export function authFormError(error: AuthErrorLike): FormErrorKey {
  if (isRateLimited(error)) return "rateLimited";
  switch (error.code) {
    case "invalid_credentials":
      return "invalidCredentials";
    case "email_not_confirmed":
      return "emailNotConfirmed";
    case "weak_password":
      return "weakPassword";
    case "same_password":
      return "samePassword";
    case "session_not_found":
    case "session_expired":
    case "refresh_token_not_found":
    case "reauthentication_needed":
      return "sessionExpired";
    case "otp_expired":
    case "flow_state_expired":
      return "linkInvalid";
    default:
      return "generic";
  }
}
