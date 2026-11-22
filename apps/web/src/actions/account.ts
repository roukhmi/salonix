"use server";

import { isLocale, profileUpdateSchema } from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fieldErrorsFrom, type ActionResult } from "@/lib/form-result";
import { rememberLocale } from "@/lib/locale-cookie";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

export type ProfileField = "fullName" | "phone" | "locale";

/**
 * Updates the caller's own profile. Only the columns granted to users are written
 * (`full_name, phone, locale`); the row is selected by the verified session, never by a
 * client-supplied id. Choosing another language reopens the page in that language.
 */
export async function updateProfileAction(input: unknown): Promise<ActionResult<ProfileField>> {
  const raw = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const parsed = profileUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom<ProfileField>(parsed.error.issues) };
  }

  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  if (!userId) return { ok: false, formError: "sessionExpired" };

  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      phone: parsed.data.phone,
      locale: parsed.data.locale,
    })
    .eq("id", userId)
    .select("id")
    .maybeSingle();
  if (error || !data) {
    console.error("[account] profile update failed", error?.code, error?.message);
    return { ok: false, formError: "generic" };
  }

  revalidatePath("/", "layout");
  if (isLocale(raw.currentLocale) && raw.currentLocale !== parsed.data.locale) {
    await rememberLocale(parsed.data.locale);
    redirect(`/${parsed.data.locale}/account?status=saved`);
  }
  return { ok: true };
}
