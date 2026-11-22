import "server-only";
import { isLocale, type AccountType, type Locale } from "@salonix/validation";
import { cache } from "react";
import { createClient, type ServerSupabaseClient } from "@/lib/supabase/server";

export interface ViewerFlags {
  accountType: AccountType | null;
  locale: Locale | null;
  isSalonMember: boolean;
}

export interface Viewer extends ViewerFlags {
  id: string;
  email: string | null;
  fullName: string;
  phone: string | null;
}

interface ProfileRow {
  full_name: string | null;
  phone: string | null;
  locale: string | null;
  account_type: string | null;
}

function toAccountType(value: string | null | undefined): AccountType | null {
  return value === "customer" || value === "business" ? value : null;
}

async function loadProfile(supabase: ServerSupabaseClient, userId: string) {
  const [profile, membership] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, phone, locale, account_type")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("salon_members")
      .select("salon_id", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);
  if (profile.error) console.error("[viewer] profile query failed", profile.error.message);
  if (membership.error) console.error("[viewer] membership query failed", membership.error.message);
  return {
    profile: (profile.data ?? null) as ProfileRow | null,
    isSalonMember: (membership.count ?? 0) > 0,
  };
}

/** Account type, preferred locale and salon membership of `userId` (RLS: own rows only). */
export async function loadViewerFlags(
  supabase: ServerSupabaseClient,
  userId: string,
): Promise<ViewerFlags> {
  const { profile, isSalonMember } = await loadProfile(supabase, userId);
  return {
    accountType: toAccountType(profile?.account_type),
    locale: isLocale(profile?.locale) ? profile.locale : null,
    isSalonMember,
  };
}

/** The verified user id of the current request, or null. */
export async function currentUserId(supabase: ServerSupabaseClient): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error) return null;
    const sub = data?.claims?.sub;
    return typeof sub === "string" && sub.length > 0 ? sub : null;
  } catch (error) {
    console.error("[viewer] session verification failed", error);
    return null;
  }
}

/**
 * The signed-in user for this request (verified with getClaims, never getSession), with their
 * profile and whether they belong to a salon. Cached per request.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  let userId: string;
  let email: string | null = null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    if (error || typeof sub !== "string" || sub.length === 0) return null;
    userId = sub;
    email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  } catch (error) {
    console.error("[viewer] session verification failed", error);
    return null;
  }

  const { profile, isSalonMember } = await loadProfile(supabase, userId);
  return {
    id: userId,
    email,
    fullName: profile?.full_name ?? "",
    phone: profile?.phone ?? null,
    locale: isLocale(profile?.locale) ? profile.locale : null,
    accountType: toAccountType(profile?.account_type),
    isSalonMember,
  };
});
