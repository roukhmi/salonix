import "server-only";
import { notFound } from "next/navigation";
import { getSalonPage } from "@/lib/marketplace";
import type { SalonPage } from "@/lib/marketplace-types";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isSalonSlug(slug: string): boolean {
  return slug.length <= 80 && SLUG_RE.test(slug);
}

/**
 * The salon page for `slug`, or the localized 404 (unknown, unpublished for this visitor, or a
 * malformed slug). Other failures throw to the error boundary, which offers a retry.
 */
export async function loadSalonPage(slug: string): Promise<SalonPage> {
  if (!isSalonSlug(slug)) notFound();
  const result = await getSalonPage(slug);
  if (!result.ok) {
    if (result.code === "NOT_FOUND" || result.code === "INVALID_FILTER") notFound();
    throw new Error(`get_salon_page failed: ${result.code}`);
  }
  return result.data;
}
