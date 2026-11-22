import createIntlMiddleware from "next-intl/middleware";
import { NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { mergeCookieHeader, refreshSession } from "@/lib/supabase/proxy";

const handleI18nRouting = createIntlMiddleware(routing);

/**
 * Runs before every page request:
 *  1. Refreshes the Supabase session cookie (when there is one).
 *  2. Applies locale routing: `/` and unprefixed paths go to `/{locale}/…` using the NEXT_LOCALE
 *     cookie, then Accept-Language, then French.
 *
 * Not a security boundary: protected pages and every Server Action re-check the session.
 * On Netlify this runs at the edge, so it must stay edge-safe: no Node-only APIs and no
 * database drivers (Supabase Auth is reached over fetch).
 */
export async function proxy(request: NextRequest) {
  const session = await refreshSession(request);

  let intlRequest = request;
  if (session.cookies.length > 0) {
    // Forward the refreshed cookies to this request's render. A copy WITHOUT the body: the
    // original request (and a Server Action's form data) still reaches the page untouched.
    const headers = new Headers(request.headers);
    headers.set("cookie", mergeCookieHeader(request.cookies.getAll(), session.cookies));
    intlRequest = new NextRequest(request.url, { method: request.method, headers });
  }

  const response = handleI18nRouting(intlRequest);

  for (const { name, value, options } of session.cookies) {
    response.cookies.set(name, value, options);
  }
  for (const [key, value] of Object.entries(session.headers)) {
    response.headers.set(key, value);
  }
  return response;
}

export const config = {
  // Every page request, except Next.js internals, files with an extension (static assets,
  // icons) and the non-localized auth callback (/auth/confirm).
  matcher: ["/((?!_next|_vercel|auth/|api/|.*\\..*).*)"],
};
