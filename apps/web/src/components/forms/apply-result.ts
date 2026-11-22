"use client";

import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import type { ActionResult, FormErrorKey } from "@/lib/form-result";

/**
 * Applies a failed server-action result to the form: field errors go to their inputs (the
 * values the user typed stay in place), and the form-level error is returned.
 */
export function applyActionResult<Values extends FieldValues>(
  result: ActionResult | undefined,
  setError: UseFormSetError<Values>,
): FormErrorKey | undefined {
  if (!result || result.ok) return undefined;
  let focused = false;
  for (const [field, message] of Object.entries(result.fieldErrors ?? {})) {
    if (!message) continue;
    setError(field as Path<Values>, { type: "server", message }, { shouldFocus: !focused });
    focused = true;
  }
  return result.formError;
}
