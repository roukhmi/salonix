import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpMetadata,
  signUpSchema,
} from "./auth";
import { isValidationKey } from "./keys";

const validSignUp = {
  fullName: "  Salma Bennani ",
  email: "  Salma.Bennani@Example.MA ",
  password: "s3cure-pass",
  accountType: "customer",
  locale: "ar",
} as const;

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.error?.issues[0]?.message;
}

describe("U-VAL-02 auth schemas", () => {
  it("accepts and normalises a valid sign-up", () => {
    const data = signUpSchema.parse(validSignUp);
    expect(data.fullName).toBe("Salma Bennani");
    expect(data.email).toBe("salma.bennani@example.ma");
    expect(signUpMetadata(data)).toEqual({
      full_name: "Salma Bennani",
      locale: "ar",
      account_type: "customer",
    });
  });

  it.each([
    [{ email: "" }, "required"],
    [{ email: "not-an-email" }, "invalidEmail"],
    [{ password: "short" }, "passwordTooShort"],
    [{ password: "é".repeat(37) }, "passwordTooLong"], // 74 bytes in UTF-8
    [{ fullName: "A" }, "nameTooShort"],
    [{ fullName: "x".repeat(121) }, "nameTooLong"],
    [{ accountType: "admin" }, "invalidAccountType"],
    [{ locale: "es" }, "invalidLocale"],
  ])("rejects %o with %s", (patch, key) => {
    const result = signUpSchema.safeParse({ ...validSignUp, ...patch });
    expect(result.success).toBe(false);
    expect(firstMessage(result)).toBe(key);
  });

  it("accepts a 72-byte password and rejects 73 bytes", () => {
    expect(signUpSchema.safeParse({ ...validSignUp, password: "a".repeat(72) }).success).toBe(true);
    expect(signUpSchema.safeParse({ ...validSignUp, password: "a".repeat(73) }).success).toBe(
      false,
    );
  });

  it("sign-in only requires a password to be present", () => {
    expect(signInSchema.safeParse({ email: "a@b.ma", password: "x" }).success).toBe(true);
    expect(firstMessage(signInSchema.safeParse({ email: "a@b.ma", password: "" }))).toBe(
      "required",
    );
  });

  it("forgot-password validates the email", () => {
    expect(firstMessage(forgotPasswordSchema.safeParse({ email: "nope" }))).toBe("invalidEmail");
  });

  it("reset-password requires matching passwords, reported on confirmPassword", () => {
    const result = resetPasswordSchema.safeParse({
      password: "long-enough-1",
      confirmPassword: "long-enough-2",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["confirmPassword"]);
    expect(firstMessage(result)).toBe("passwordsDoNotMatch");
  });

  it("every issue message is a translatable key", () => {
    const result = signUpSchema.safeParse({
      fullName: "",
      email: "x",
      password: "1",
      accountType: "?",
      locale: "?",
    });
    expect(result.success).toBe(false);
    for (const issue of result.error?.issues ?? []) {
      expect(isValidationKey(issue.message), issue.message).toBe(true);
    }
  });
});
