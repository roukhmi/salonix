"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { signInSchema, type SignInInput } from "@salonix/validation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { signInAction } from "@/actions/auth";
import { applyActionResult } from "@/components/forms/apply-result";
import { FormField } from "@/components/forms/form-field";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { useFormMessages } from "@/components/forms/use-form-messages";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import type { FormErrorKey } from "@/lib/form-result";

export function SignInForm({ next }: { next: string | null }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const messages = useFormMessages();
  const [formError, setFormError] = useState<FormErrorKey>();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema, undefined, { raw: true }),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(undefined);
    const result = await signInAction({ ...values, next, locale });
    setFormError(applyActionResult(result, setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" data-testid="sign-in-form">
      {formError ? <Alert tone="error">{messages.form(formError)}</Alert> : null}
      <FormField id="email" label={t("fields.email")} error={messages.field(errors.email?.message)}>
        {(control) => (
          <Input
            {...control}
            type="email"
            autoComplete="email"
            inputMode="email"
            dir="ltr"
            {...register("email")}
          />
        )}
      </FormField>
      <FormField
        id="password"
        label={t("fields.password")}
        error={messages.field(errors.password?.message)}
      >
        {(control) => (
          <PasswordInput {...control} autoComplete="current-password" {...register("password")} />
        )}
      </FormField>
      <div className="flex justify-end">
        <Link
          href="/forgot-password"
          className="inline-flex min-h-11 items-center rounded-md text-[0.9375rem] font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t("signIn.forgot")}
        </Link>
      </div>
      <SubmitButton pending={isSubmitting} pendingLabel={t("signIn.submitting")} className="w-full">
        {t("signIn.submit")}
      </SubmitButton>
    </form>
  );
}
