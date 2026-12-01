import { createClient } from "@supabase/supabase-js";
import type { Database } from "@salonix/types";
import { getStorageAdapter } from "./storage";

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321";
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";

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
