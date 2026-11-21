import "server-only";
import type { Locale } from "@salonix/validation";
import { redirect } from "next/navigation";
import { signInPathFor } from "@/lib/destinations";
import { getViewer, type Viewer } from "@/lib/viewer";

/**
 * Protected pages: without a verified session, go to sign-in and come back to `path`
 * afterwards (AUTH-09). Data access is still enforced by RLS.
 */
export async function requireViewer(locale: Locale, path: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(signInPathFor(locale, path));
  return viewer;
}
