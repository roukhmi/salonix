import { z } from "zod";
import { localeSchema } from "./locale";

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt (Supabase Auth) only uses the first 72 bytes; longer passwords are rejected. */
export const PASSWORD_MAX_BYTES = 72;

export const ACCOUNT_TYPES = ["customer", "business"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, { error: "required" })
  .pipe(z.email({ error: "invalidEmail" }));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { error: "passwordTooShort" })
  .refine((value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES, {
    error: "passwordTooLong",
  });

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, { error: "nameTooShort" })
  .max(120, { error: "nameTooLong" });

export const accountTypeSchema = z.enum(ACCOUNT_TYPES, { error: "invalidAccountType" });

export const signUpSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
  accountType: accountTypeSchema,
  locale: localeSchema,
});
export type SignUpInput = z.input<typeof signUpSchema>;
export type SignUpData = z.output<typeof signUpSchema>;

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { error: "required" }),
});
export type SignInInput = z.input<typeof signInSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.input<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, { error: "required" }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    error: "passwordsDoNotMatch",
    path: ["confirmPassword"],
  });
export type ResetPasswordInput = z.input<typeof resetPasswordSchema>;

/**
 * Metadata stored on the auth user at sign-up and read by the `handle_new_user` trigger
 * (contract in docs/database/erd.md §3.2).
 */
export function signUpMetadata(data: SignUpData) {
  return { full_name: data.fullName, locale: data.locale, account_type: data.accountType };
}
