import { publicMediaUrl } from "@salonix/api";
import { publicEnv } from "@/lib/env";

/** Public Storage URL of a salon image (`salon-public` bucket), or null for the brand fallback. */
export function salonMediaUrl(path: string | null | undefined): string | null {
  return publicMediaUrl(publicEnv().supabaseUrl, path);
}
