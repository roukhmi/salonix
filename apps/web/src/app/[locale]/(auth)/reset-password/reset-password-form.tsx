"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  PASSWORD_MIN_LENGTH,
  resetPasswordSchema,
  type ResetPasswordInput,
} from "@salonix/validation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { resetPasswordAction } from "@/actions/auth";
import { applyActionResult } from "@/components/forms/apply-result";
import { FormField } from "@/components/forms/form-field";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { useFormMessages } from "@/components/forms/use-form-messages";
import { Alert } from "@/components/ui/alert";
import { formatNumber } from "@/lib/format";
import type { FormErrorKey } from "@/lib/form-result";

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const messages = useFormMessages();
  const [formError, setFormError] = useState<FormErrorKey>();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema, undefined, { raw: true }),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(undefined);
    const result = await resetPasswordAction({ ...values, locale });
    setFormError(applyActionResult(result, setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" data-testid="reset-password-form">
      {formError ? <Alert tone="error">{messages.form(formError)}</Alert> : null}
      <FormField
        id="password"
        label={t("fields.newPassword")}
        hint={t("fields.passwordHint", { min: formatNumber(PASSWORD_MIN_LENGTH, locale) })}
        error={messages.field(errors.password?.message)}
      >
        {(control) => (
          <PasswordInput {...control} autoComplete="new-password" {...register("password")} />
        )}
      </FormField>
      <FormField
        id="confirmPassword"
        label={t("fields.confirmPassword")}
        error={messages.field(errors.confirmPassword?.message)}
      >
        {(control) => (
          <PasswordInput
            {...control}
            autoComplete="new-password"
            {...register("confirmPassword")}
          />
        )}
      </FormField>
      <SubmitButton pending={isSubmitting} pendingLabel={t("reset.submitting")} className="w-full">
        {t("reset.submit")}
      </SubmitButton>
    </form>
  );
}
