"use client";

import { isValidationKey } from "@salonix/validation";
import { useTranslations } from "next-intl";
import type { FormErrorKey } from "@/lib/form-result";

/**
 * Translators for form errors: `field(message)` turns a schema message (a ValidationKey) into
 * text, `form(key)` translates a form-level error.
 */
export function useFormMessages() {
  const tValidation = useTranslations("validation");
  const tForm = useTranslations("formErrors");
  return {
    field(message: string | undefined): string | undefined {
      if (!message) return undefined;
      return isValidationKey(message) ? tValidation(message) : tForm("generic");
    },
    form(key: FormErrorKey | undefined): string | undefined {
      return key ? tForm(key) : undefined;
    },
  };
}
