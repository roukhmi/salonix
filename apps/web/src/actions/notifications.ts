"use server";

import { DEFAULT_LOCALE, isLocale } from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/booking-selection";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

function record(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
}

export type MarkReadResult = { ok: true } | { ok: false };

/**
 * Marks one notification (or all of them) as read. `read_at` is the only column the user may
 * update, and RLS limits the update to their own rows (NOT-06).
 */
export async function markNotificationsReadAction(input: unknown): Promise<MarkReadResult> {
  const raw = record(input);
  const locale = isLocale(raw.locale) ? raw.locale : DEFAULT_LOCALE;
  const id = raw.id;
  if (id !== "all" && !isUuid(id)) return { ok: false };

  const supabase = await createClient();
  const userId = await currentUserId(supabase);
  if (!userId) return { ok: false };

  let query = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (id !== "all") query = query.eq("id", id);
  const { error } = await query;
  if (error) {
    console.error("[notifications] mark as read failed", error.code, error.message);
    return { ok: false };
  }
  // The header bell on every page shows the unread count.
  revalidatePath(`/${locale}`, "layout");
  return { ok: true };
}
