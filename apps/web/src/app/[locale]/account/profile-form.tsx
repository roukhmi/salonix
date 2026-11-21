"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LOCALES, profileUpdateSchema, type ProfileUpdateInput } from "@salonix/validation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { updateProfileAction } from "@/actions/account";
import { applyActionResult } from "@/components/forms/apply-result";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useFormMessages } from "@/components/forms/use-form-messages";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { FormErrorKey } from "@/lib/form-result";

export function ProfileForm({ defaults }: { defaults: ProfileUpdateInput }) {
  const t = useTranslations("account");
  const tLanguage = useTranslations("language");
  const locale = useLocale();
  const messages = useFormMessages();
  const [formError, setFormError] = useState<FormErrorKey>();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProfileUpdateInput>({
    resolver: zodResolver(profileUpdateSchema, undefined, { raw: true }),
    defaultValues: defaults,
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(undefined);
    setSaved(false);
    const result = await updateProfileAction({ ...values, currentLocale: locale });
    if (result?.ok) {
      setSaved(true);
      return;
    }
    setFormError(applyActionResult(result, setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5" data-testid="profile-form">
      {formError ? <Alert tone="error">{messages.form(formError)}</Alert> : null}
      {saved ? <Alert tone="success">{t("saved")}</Alert> : null}
      <FormField
        id="fullName"
        label={t("fields.fullName")}
        error={messages.field(errors.fullName?.message)}
      >
        {(control) => <Input {...control} autoComplete="name" {...register("fullName")} />}
      </FormField>
      <FormField
        id="phone"
        label={t("fields.phone")}
        hint={t("fields.phoneHint")}
        optional
        error={messages.field(errors.phone?.message)}
      >
        {(control) => (
          <Input
            {...control}
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            dir="ltr"
            {...register("phone")}
          />
        )}
      </FormField>
      <FormField
        id="locale"
        label={t("fields.locale")}
        error={messages.field(errors.locale?.message)}
      >
        {(control) => (
          <NativeSelect {...control} {...register("locale")}>
            {LOCALES.map((value) => (
              <option key={value} value={value} lang={value}>
                {tLanguage(`names.${value}`)}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <SubmitButton pending={isSubmitting} pendingLabel={t("saving")}>
        {t("save")}
      </SubmitButton>
    </form>
  );
}
