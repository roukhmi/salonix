import { createClient } from "@supabase/supabase-js";
import type { Database } from "@salonix/types";
import { getStorageAdapter } from "./storage";

/**
 * Supabase project of this build. Development and tests fall back to the local CLI stack (its
 * fixed publishable key is public); a production build must be configured explicitly, so it can
 * never ship pointing at localhost (security review SR-02).
 */
function config(name: string, value: string | undefined, local: string) {
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${name} must be set for production builds.`);
  }
  return local;
}

// Static `process.env.EXPO_PUBLIC_*` reads: Expo only inlines variables written this way.
const SUPABASE_URL = config(
  "EXPO_PUBLIC_SUPABASE_URL",
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  "http://127.0.0.1:54321",
);
const SUPABASE_ANON_KEY = config(
  "EXPO_PUBLIC_SUPABASE_ANON_KEY",
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH",
);

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: {
      getItem: (key) => getStorageAdapter().getItem(key),
      setItem: (key, value) => getStorageAdapter().setItem(key, value),
      removeItem: (key) => getStorageAdapter().removeItem(key),
    },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
