import type { Database } from "@salonix/types";
import { createBrowserClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";

/**
 * Supabase client for Client Components (e.g. Realtime in later phases). It shares the session
 * cookie with the server. Phase 1 mutations go through Server Actions instead.
 */
export function createClient() {
  const { supabaseUrl, supabasePublishableKey } = publicEnv();
  return createBrowserClient<Database>(supabaseUrl, supabasePublishableKey);
}
