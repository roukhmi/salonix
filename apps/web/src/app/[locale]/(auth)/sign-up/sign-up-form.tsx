"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  PASSWORD_MIN_LENGTH,
  signUpSchema,
  type AccountType,
  type SignUpInput,
} from "@salonix/validation";
import { MailCheck, Scissors, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { signUpAction } from "@/actions/auth";
import { applyActionResult } from "@/components/forms/apply-result";
import { ChoiceCard } from "@/components/forms/choice-card";
import { Fieldset, FormField } from "@/components/forms/form-field";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { useFormMessages } from "@/components/forms/use-form-messages";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { formatNumber, isolate } from "@/lib/format";
import type { FormErrorKey } from "@/lib/form-result";

function SignUpSuccess({ email }: { email: string }) {
  const t = useTranslations("auth.signUp");
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <div role="status" className="space-y-4 text-center" data-testid="sign-up-success">
      <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
        <MailCheck aria-hidden="true" className="size-7" />
      </span>
      <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold outline-none">
        {t("successTitle")}
      </h2>
      <p className="text-muted-foreground">{t("successText", { email: isolate(email) })}</p>
      <Link href="/" className={buttonVariants({ variant: "secondary" })}>
        {t("successBack")}
      </Link>
    </div>
  );
}

export function SignUpForm({ initialType }: { initialType: AccountType }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const messages = useFormMessages();
  const [formError, setFormError] = useState<FormErrorKey>();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema, undefined, { raw: true }),
    defaultValues: { fullName: "", email: "", password: "", accountType: initialType, locale },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(undefined);
    const result = await signUpAction({ ...values, locale });
    if (result?.ok) {
      setSentTo(values.email.trim());
      return;
    }
    setFormError(applyActionResult(result, setError));
  });

  if (sentTo !== null) return <SignUpSuccess email={sentTo} />;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" data-testid="sign-up-form">
      {formError ? <Alert tone="error">{messages.form(formError)}</Alert> : null}
      <Fieldset
        id="accountType"
        legend={t("fields.accountType")}
        error={messages.field(errors.accountType?.message)}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard
            type="radio"
            value="customer"
            icon={<UserRound aria-hidden="true" className="size-4.5 text-primary" />}
            title={t("accountType.customer.title")}
            description={t("accountType.customer.text")}
            {...register("accountType")}
          />
          <ChoiceCard
            type="radio"
            value="business"
            icon={<Scissors aria-hidden="true" className="size-4.5 text-primary" />}
            title={t("accountType.business.title")}
            description={t("accountType.business.text")}
            {...register("accountType")}
          />
        </div>
      </Fieldset>
      <FormField
        id="fullName"
        label={t("fields.fullName")}
        error={messages.field(errors.fullName?.message)}
      >
        {(control) => <Input {...control} autoComplete="name" {...register("fullName")} />}
      </FormField>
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
        hint={t("fields.passwordHint", { min: formatNumber(PASSWORD_MIN_LENGTH, locale) })}
        error={messages.field(errors.password?.message)}
      >
        {(control) => (
          <PasswordInput {...control} autoComplete="new-password" {...register("password")} />
        )}
      </FormField>
      <SubmitButton pending={isSubmitting} pendingLabel={t("signUp.submitting")} className="w-full">
        {t("signUp.submit")}
      </SubmitButton>
    </form>
  );
}
