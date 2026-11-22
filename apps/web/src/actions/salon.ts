"use server";

import { createSalonSchema, DEFAULT_LOCALE, isLocale } from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrorsFrom, type FieldErrors } from "@/lib/form-result";
import { createSalonFailureFrom, type CreateSalonFailure } from "@/lib/salon-errors";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

export type CreateSalonField = "name" | "audience" | "cityId" | "categoryIds" | "neighborhoodId";

export type CreateSalonResult =
  | { ok: false; fieldErrors: FieldErrors<CreateSalonField> }
  | { ok: false; failure: CreateSalonFailure };

/**
 * Creates a draft salon through the `create_salon` RPC, which makes the caller its owner
 * (identity comes from the session inside the function). On success the dashboard reopens
 * and highlights the new salon.
 */
export async function createSalonAction(input: unknown): Promise<CreateSalonResult> {
  const raw = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const locale = isLocale(raw.locale) ? raw.locale : DEFAULT_LOCALE;
  const parsed = createSalonSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom<CreateSalonField>(parsed.error.issues) };
  }

  const supabase = await createClient();
  if (!(await currentUserId(supabase))) {
    return { ok: false, failure: { key: "NOT_AUTHORIZED" } };
  }

  const { data, error } = await supabase.rpc("create_salon", {
    p_name: parsed.data.name,
    p_audience: parsed.data.audience,
    p_city_id: parsed.data.cityId,
    p_category_ids: parsed.data.categoryIds,
    // Optional argument with a SQL default of null: omit it rather than sending null.
    p_neighborhood_id: parsed.data.neighborhoodId ?? undefined,
  });
  if (error) {
    const failure = createSalonFailureFrom(error);
    if (failure.key === "UNKNOWN") {
      console.error("[dashboard] create_salon failed", error.code, error.message);
    }
    return { ok: false, failure };
  }

  const salon = (Array.isArray(data) ? data[0] : data) as { id?: unknown } | null;
  const created = typeof salon?.id === "string" ? `?created=${encodeURIComponent(salon.id)}` : "";
  revalidatePath("/", "layout");
  redirect(`/${locale}/dashboard${created}`);
}
