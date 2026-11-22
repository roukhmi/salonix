import type { Locale } from "@salonix/validation";

export interface DestinationViewer {
  accountType: string | null | undefined;
  isSalonMember: boolean;
}

/**
 * Salon members and business accounts see the dashboard; `account_type` is only a UI hint and
 * never grants anything (permissions come from RLS and `salon_members`).
 */
export function canSeeDashboard(viewer: DestinationViewer): boolean {
  return viewer.isSalonMember || viewer.accountType === "business";
}

/** Where a user lands after signing in or confirming their email. */
export function defaultDestination(viewer: DestinationViewer, locale: Locale): string {
  return canSeeDashboard(viewer) ? `/${locale}/dashboard` : `/${locale}/account`;
}

/** The sign-in URL that brings the user back to `path` afterwards. */
export function signInPathFor(locale: Locale, path: string): string {
  return `/${locale}/sign-in?next=${encodeURIComponent(path)}`;
}
