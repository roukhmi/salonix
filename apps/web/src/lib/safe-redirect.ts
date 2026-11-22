import { isLocale, type Locale } from "@salonix/validation";

/** A placeholder origin: only used to resolve relative paths, never requested. */
const LOCAL_ORIGIN = "http://salonix.invalid";

const MAX_LENGTH = 512;

/**
 * Whitespace, control characters and backslashes. URL parsers strip or reinterpret them
 * (`/\tevil.com`, `/\evil.com` become `//evil.com`), so any path containing one is refused.
 */
const WHITESPACE = /\s/u;
const BACKSLASH = 0x5c;

/** Checked by code point, so this source file needs no invisible characters or escapes. */
function hasUnsafeCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === BACKSLASH) return true;
    if (WHITESPACE.test(char)) return true; // spaces, NBSP, U+2028/2029 and other Unicode spaces
  }
  return false;
}

/** Encoded `/` or `\`: another layer might decode them into `//host`. */
const ENCODED_SEPARATORS = /%(?:2f|5c)/i;

/** Pages that make no sense as a destination after signing in. */
const AUTH_SEGMENTS = new Set(["sign-in", "sign-up", "forgot-password", "reset-password"]);

/**
 * Returns `value` normalised as a same-origin path (`/path?query#hash`), or `null` when it could
 * lead anywhere else: absolute and protocol-relative URLs, `javascript:` and other schemes,
 * backslash tricks, control characters, encoded separators, over-long input.
 */
export function safeRelativePath(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_LENGTH) return null;
  if (hasUnsafeCharacter(value)) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;

  let url: URL;
  try {
    url = new URL(value, LOCAL_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== LOCAL_ORIGIN || ENCODED_SEPARATORS.test(url.pathname)) return null;
  if (url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Validates the `next` parameter of the sign-in page: a same-origin path inside the localized
 * app (`/{locale}/…`) that is not itself an authentication page. Anything else returns `null`
 * and the caller falls back to the user's default destination.
 */
export function safeNextPath(value: unknown): string | null {
  const path = safeRelativePath(value);
  if (path === null) return null;
  const pathname = path.split(/[?#]/, 1)[0] ?? "";
  const [, locale, firstSegment = ""] = pathname.split("/");
  if (!isLocale(locale)) return null;
  if (AUTH_SEGMENTS.has(firstSegment)) return null;
  return path;
}

/**
 * Prefixes a locale-less path with `locale`: `/` → `/fr`, `/?a=1` → `/fr?a=1`,
 * `/sign-in` → `/fr/sign-in`. Unsafe input falls back to the locale's home page.
 */
export function localizedPath(locale: Locale, path: unknown): string {
  const safe = safeRelativePath(path) ?? "/";
  if (safe === "/" || safe.startsWith("/?") || safe.startsWith("/#")) {
    return `/${locale}${safe.slice(1)}`;
  }
  return `/${locale}${safe}`;
}

/** Removes a leading `/{locale}` segment: `/fr/sign-in?x` → `/sign-in?x`, `/fr` → `/`. */
export function stripLocale(path: string): string {
  const match = /^\/([a-z]{2})(?=\/|\?|#|$)/.exec(path);
  if (!match || !isLocale(match[1])) return path;
  const rest = path.slice(match[0].length);
  return rest.startsWith("/") ? rest : `/${rest}`;
}
