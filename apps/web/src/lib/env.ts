import { z } from "zod";

/** `http(s)://` only; `localhost` and IP addresses are valid (local stack, CI). */
const httpUrl = z.url({ protocol: /^https?$/ });

/**
 * Public configuration of the web app. Every value is safe to ship to the browser: the
 * Supabase secret key is never read here (AGENTS.md, AD-03).
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().trim().min(1),
  NEXT_PUBLIC_SITE_URL: httpUrl,
});

export interface PublicEnv {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** Absolute origin used for auth redirects, without a trailing slash. */
  siteUrl: string;
}

export type PublicEnvSource = Partial<Record<keyof z.input<typeof publicEnvSchema>, string>>;

/**
 * Validates the public environment. The error names the variables at fault but never prints
 * their values.
 */
export function parsePublicEnv(source: PublicEnvSource): PublicEnv {
  const result = publicEnvSchema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(
      `Missing or invalid environment variables: ${names.join(", ")}. ` +
        "Set them in apps/web/.env.local (development), the CI job or Netlify.",
    );
  }
  return {
    supabaseUrl: result.data.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, ""),
    supabasePublishableKey: result.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    siteUrl: result.data.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, ""),
  };
}

let cached: PublicEnv | undefined;

/**
 * The validated public environment. Each `process.env.NEXT_PUBLIC_*` reference is written out
 * literally so Next.js can inline it into client bundles.
 */
export function publicEnv(): PublicEnv {
  cached ??= parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
  return cached;
}
