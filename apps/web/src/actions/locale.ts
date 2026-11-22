"use server";

import { isLocale } from "@salonix/validation";
import { redirect } from "next/navigation";
import { rememberLocale } from "@/lib/locale-cookie";
import { localizedPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

/**
 * Language switcher: remembers the choice (NEXT_LOCALE cookie), saves it on the profile of a
 * signed-in user, and reopens the same page in the new language. `path` is the current path
 * without its locale prefix; anything that is not a same-origin path goes to the home page.
 */
export async function switchLocaleAction(formData: FormData): Promise<void> {
  const locale = formData.get("locale");
  if (!isLocale(locale)) return;

  await rememberLocale(locale);

  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  if (userId) {
    const { error } = await supabase.from("profiles").update({ locale }).eq("id", userId);
    if (error) console.error("[locale] could not save the profile language", error.message);
  }

  redirect(localizedPath(locale, formData.get("path")));
}
