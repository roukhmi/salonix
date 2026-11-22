"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  createSalonSchema,
  MAX_SALON_CATEGORIES,
  SALON_AUDIENCES,
  type CreateSalonInput,
} from "@salonix/validation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createSalonAction } from "@/actions/salon";
import { ChoiceCard } from "@/components/forms/choice-card";
import { Fieldset, FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { useFormMessages } from "@/components/forms/use-form-messages";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { NamedOption, RegionWithCities } from "@/lib/reference-data";
import { isCreateSalonErrorKey, type CreateSalonErrorKey } from "@/lib/salon-errors";

interface CreateSalonFormProps {
  regions: RegionWithCities[];
  categories: NamedOption[];
  categoriesHint: string;
}

/** ONB-01: name, clientele, city (grouped by region) and 1–5 categories → `create_salon`. */
export function CreateSalonForm({ regions, categories, categoriesHint }: CreateSalonFormProps) {
  const t = useTranslations("dashboard.createSalon");
  const tAudience = useTranslations("salon.audience");
  const locale = useLocale();
  const messages = useFormMessages();
  const [failure, setFailure] = useState<CreateSalonErrorKey>();
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateSalonInput>({
    resolver: zodResolver(createSalonSchema, undefined, { raw: true }),
    defaultValues: { name: "", audience: undefined, cityId: "", categoryIds: [] },
  });
  const selectedCategories = watch("categoryIds") ?? [];

  const onSubmit = handleSubmit(async (values) => {
    setFailure(undefined);
    const result = await createSalonAction({ ...values, locale });
    if (!result || result.ok !== false) return;
    if ("fieldErrors" in result) {
      let focused = false;
      for (const [field, message] of Object.entries(result.fieldErrors)) {
        if (!message) continue;
        setError(field as keyof CreateSalonInput, { message }, { shouldFocus: !focused });
        focused = true;
      }
      return;
    }
    const { key, field } = result.failure;
    if (field) {
      // Shown under the field it concerns; the typed values stay in place.
      setError(field, { type: "server", message: key }, { shouldFocus: true });
    } else {
      setFailure(key);
    }
  });

  /** Field errors come either from the schema (ValidationKey) or from the RPC (error code). */
  function errorText(message: string | undefined) {
    if (!message) return undefined;
    if (isCreateSalonErrorKey(message)) return t(`errors.${message}`);
    return messages.field(message);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-7 space-y-6" data-testid="create-salon-form">
      {failure ? <Alert tone="error">{t(`errors.${failure}`)}</Alert> : null}
      <FormField
        id="name"
        label={t("name")}
        hint={t("nameHint")}
        error={errorText(errors.name?.message)}
      >
        {(control) => <Input {...control} autoComplete="organization" {...register("name")} />}
      </FormField>

      <Fieldset id="audience" legend={t("audience")} error={errorText(errors.audience?.message)}>
        <div className="grid gap-3 sm:grid-cols-3">
          {SALON_AUDIENCES.map((audience) => (
            <ChoiceCard
              key={audience}
              type="radio"
              value={audience}
              compact
              title={tAudience(audience)}
              {...register("audience")}
            />
          ))}
        </div>
      </Fieldset>

      <FormField id="cityId" label={t("city")} error={errorText(errors.cityId?.message)}>
        {(control) => (
          <NativeSelect {...control} {...register("cityId")}>
            <option value="">{t("cityPlaceholder")}</option>
            {regions.map((region) => (
              <optgroup key={region.id} label={region.name}>
                {region.cities.map((city) => (
                  <option key={city.id} value={city.id}>
                    {city.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        )}
      </FormField>

      <Fieldset
        id="categoryIds"
        legend={t("categories")}
        hint={categoriesHint}
        error={errorText(errors.categoryIds?.message ?? errors.categoryIds?.root?.message)}
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          {categories.map((category) => {
            const checked = selectedCategories.includes(category.id);
            return (
              <ChoiceCard
                key={category.id}
                type="checkbox"
                value={category.id}
                compact
                title={category.name}
                disabled={!checked && selectedCategories.length >= MAX_SALON_CATEGORIES}
                {...register("categoryIds")}
              />
            );
          })}
        </div>
      </Fieldset>

      <SubmitButton pending={isSubmitting} pendingLabel={t("submitting")}>
        {t("submit")}
      </SubmitButton>
    </form>
  );
}
