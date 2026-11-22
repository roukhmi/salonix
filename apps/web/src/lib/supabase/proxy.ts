import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

export interface CookieToSet {
  name: string;
  value: string;
  options: CookieOptions;
}

export interface SessionRefresh {
  /** Cookies the browser must store (refreshed tokens, cleared chunks). */
  cookies: CookieToSet[];
  /** Headers that keep CDNs from caching a response carrying a session (`Cache-Control`…). */
  headers: Record<string, string>;
}

/** Supabase Auth cookies are named `sb-<project-ref>-auth-token` (possibly chunked `.0`, `.1`). */
function hasAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => name.startsWith("sb-"));
}

/**
 * Refreshes the Supabase session before the page renders, so Server Components see a valid
 * access token. Edge-safe: fetch and WebCrypto only, no database access. Visitors without an
 * auth cookie cost nothing (no network call).
 */
export async function refreshSession(request: NextRequest): Promise<SessionRefresh> {
  const result: SessionRefresh = { cookies: [], headers: {} };
  if (!hasAuthCookie(request)) return result;

  const { supabaseUrl, supabasePublishableKey } = publicEnv();
  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        result.cookies = cookiesToSet;
        result.headers = headers;
      },
    },
  });

  try {
    // Verifies the JWT (and refreshes it when expired). Never trust getSession() on the server.
    await supabase.auth.getClaims();
  } catch (error) {
    console.error("[proxy] Supabase session refresh failed", error);
  }
  return result;
}

/**
 * The `Cookie` request header after applying `updates`, so the page rendered for this very
 * request already sees the refreshed session. Cleared cookies (empty value or `maxAge <= 0`)
 * are dropped.
 */
export function mergeCookieHeader(
  current: ReadonlyArray<{ name: string; value: string }>,
  updates: ReadonlyArray<CookieToSet>,
): string {
  const jar = new Map(current.map(({ name, value }) => [name, value]));
  for (const { name, value, options } of updates) {
    const cleared = value === "" || (options.maxAge !== undefined && options.maxAge <= 0);
    if (cleared) jar.delete(name);
    else jar.set(name, value);
  }
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}
