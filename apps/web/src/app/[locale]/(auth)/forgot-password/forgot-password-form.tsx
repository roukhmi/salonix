"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@salonix/validation";
import { MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { forgotPasswordAction } from "@/actions/auth";
import { applyActionResult } from "@/components/forms/apply-result";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useFormMessages } from "@/components/forms/use-form-messages";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { isolate } from "@/lib/format";
import type { FormErrorKey } from "@/lib/form-result";

function Sent({ email }: { email: string }) {
  const t = useTranslations("auth.forgot");
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <div role="status" className="space-y-3" data-testid="forgot-password-success">
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-success-soft text-success">
        <MailCheck aria-hidden="true" className="size-6" />
      </span>
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
        {t("successTitle")}
      </h2>
      <p className="text-muted-foreground">{t("successText", { email: isolate(email) })}</p>
    </div>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const messages = useFormMessages();
  const [formError, setFormError] = useState<FormErrorKey>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema, undefined, { raw: true }),
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(undefined);
    const result = await forgotPasswordAction(values);
    if (result?.ok) {
      setSentTo(values.email.trim());
      return;
    }
    setFormError(applyActionResult(result, setError));
  });

  if (sentTo !== null) return <Sent email={sentTo} />;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" data-testid="forgot-password-form">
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
      <SubmitButton pending={isSubmitting} pendingLabel={t("forgot.submitting")} className="w-full">
        {t("forgot.submit")}
      </SubmitButton>
    </form>
  );
}
