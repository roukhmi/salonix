import { describe, expect, it } from "vitest";
import { authFormError, isNeutralSignUpError, isRateLimited } from "@/lib/auth-errors";
import { canSeeDashboard, defaultDestination, signInPathFor } from "@/lib/destinations";
import { formatDate, formatNumber, formatYear } from "@/lib/format";
import { fieldErrorsFrom } from "@/lib/form-result";
import { mergeCookieHeader } from "@/lib/supabase/proxy";

describe("auth error mapping", () => {
  it.each([
    [{ code: "invalid_credentials", status: 400 }, "invalidCredentials"],
    [{ code: "email_not_confirmed", status: 400 }, "emailNotConfirmed"],
    [{ code: "over_request_rate_limit", status: 429 }, "rateLimited"],
    [{ code: "over_email_send_rate_limit", status: 429 }, "rateLimited"],
    [{ code: undefined, status: 429 }, "rateLimited"],
    [{ code: "weak_password", status: 422 }, "weakPassword"],
    [{ code: "same_password", status: 422 }, "samePassword"],
    [{ code: "session_not_found", status: 403 }, "sessionExpired"],
    [{ code: "otp_expired", status: 403 }, "linkInvalid"],
    [{ code: "unexpected_failure", status: 500 }, "generic"],
    [{}, "generic"],
  ] as const)("%o → %s", (error, expected) => {
    expect(authFormError(error)).toBe(expected);
  });

  it("treats an existing email at sign-up like a success (no enumeration)", () => {
    expect(isNeutralSignUpError({ code: "user_already_exists" })).toBe(true);
    expect(isNeutralSignUpError({ code: "email_exists" })).toBe(true);
    expect(isNeutralSignUpError({ code: "weak_password" })).toBe(false);
    expect(isRateLimited({ status: 429 })).toBe(true);
  });
});

describe("destinations after authentication", () => {
  it("sends salon members and business accounts to the dashboard, others to their account", () => {
    expect(defaultDestination({ accountType: "business", isSalonMember: false }, "fr")).toBe(
      "/fr/dashboard",
    );
    expect(defaultDestination({ accountType: "customer", isSalonMember: true }, "ar")).toBe(
      "/ar/dashboard",
    );
    expect(defaultDestination({ accountType: "customer", isSalonMember: false }, "en")).toBe(
      "/en/account",
    );
    expect(canSeeDashboard({ accountType: null, isSalonMember: false })).toBe(false);
  });

  it("builds the sign-in URL with an encoded next parameter", () => {
    expect(signInPathFor("fr", "/fr/dashboard")).toBe("/fr/sign-in?next=%2Ffr%2Fdashboard");
  });
});

describe("number and date formatting (I18N-05)", () => {
  it("uses Latin digits in every language", () => {
    expect(formatNumber(8, "ar")).toBe("8");
    expect(formatNumber(1500, "en")).toBe("1,500");
    expect(formatYear(new Date("2026-11-21T12:00:00Z"), "ar")).toBe("2026");
    expect(formatDate("2026-11-21T12:00:00Z", "ar")).toMatch(/^21 .+ 2026$/);
    expect(formatDate("2026-11-21T12:00:00Z", "fr")).toBe("21 novembre 2026");
    expect(formatDate("2026-11-21T12:00:00Z", "en")).toBe("21 November 2026");
  });
});

describe("server action field errors", () => {
  it("keeps the first validation key per field", () => {
    expect(
      fieldErrorsFrom([
        { path: ["email"], message: "invalidEmail" },
        { path: ["email"], message: "required" },
        { path: ["password"], message: "passwordTooShort" },
        { path: ["accountType"], message: "Invalid input: expected string" },
      ]),
    ).toEqual({ email: "invalidEmail", password: "passwordTooShort", accountType: "required" });
  });
});

describe("proxy cookie forwarding", () => {
  it("applies refreshed cookies and drops cleared ones", () => {
    const header = mergeCookieHeader(
      [
        { name: "NEXT_LOCALE", value: "ar" },
        { name: "sb-x-auth-token.0", value: "old0" },
        { name: "sb-x-auth-token.1", value: "old1" },
      ],
      [
        { name: "sb-x-auth-token.0", value: "new0", options: { path: "/" } },
        { name: "sb-x-auth-token.1", value: "", options: { maxAge: 0 } },
      ],
    );
    expect(header).toBe("NEXT_LOCALE=ar; sb-x-auth-token.0=new0");
  });
});
