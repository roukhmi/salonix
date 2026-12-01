import "server-only";
import type { Locale } from "@salonix/validation";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireViewer } from "@/lib/require-viewer";
import { createClient } from "@/lib/supabase/server";
import { getViewer, type Viewer } from "@/lib/viewer";

export type PlatformRole = "admin" | "moderator";

/** The caller's platform role (RLS: own row only), or null. Cached per request. */
export const getPlatformRole = cache(async (): Promise<PlatformRole | null> => {
  const viewer = await getViewer();
  if (!viewer) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("platform_roles")
    .select("role")
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (error) {
    console.error("[admin] platform role query failed", error.message);
    return null;
  }
  const role = (data as { role?: string } | null)?.role;
  return role === "admin" || role === "moderator" ? role : null;
});

/**
 * Admin pages: signed-out visitors go to sign-in; signed-in users without the required platform
 * role get a 404, so the admin area is not revealed. Every RPC checks the role again.
 */
export async function requirePlatformRole(
  locale: Locale,
  path: string,
  allowed: readonly PlatformRole[] = ["admin", "moderator"],
): Promise<{ viewer: Viewer; role: PlatformRole }> {
  const viewer = await requireViewer(locale, path);
  const role = await getPlatformRole();
  if (!role || !allowed.includes(role)) notFound();
  return { viewer, role };
}
