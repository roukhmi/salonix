/** Buckets created by the Phase 2 migrations (docs/database/phase-2-contracts.md §6). */
export type PublicBucket = "salon-public";

/**
 * Public URL of an object in a public bucket: `${supabaseUrl}/storage/v1/object/public/<bucket>/<path>`.
 * Each path segment is URL-encoded; a missing path returns null so the UI can use its fallback art.
 * Private customer photos never use this: they are served through short-lived signed URLs.
 */
export function publicMediaUrl(
  supabaseUrl: string,
  path: string | null | undefined,
  bucket: PublicBucket = "salon-public",
): string | null {
  if (!path) return null;
  const segments = path.split("/").filter((segment) => segment !== "");
  if (segments.length === 0 || segments.some((segment) => segment === "." || segment === "..")) {
    return null;
  }
  const base = supabaseUrl.replace(/\/+$/, "");
  return `${base}/storage/v1/object/public/${bucket}/${segments.map(encodeURIComponent).join("/")}`;
}
