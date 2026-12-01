import type { Locale } from "@salonix/validation";
import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { Link } from "@/i18n/navigation";
import { getPlatformRole } from "@/lib/admin";
import { canSeeDashboard } from "@/lib/destinations";
import { getViewer } from "@/lib/viewer";
import { LanguageSwitcher } from "./language-switcher";
import { DesktopNav, MobileNav, type NavItem } from "./site-nav";

/**
 * Signed out: Sign in, Create account. Signed in: My account, Dashboard (salon members and
 * business accounts only — AUTH-10), Admin (platform staff only), Sign out. The language switcher is always visible.
 */
export async function SiteHeader({ locale }: { locale: Locale }) {
  const viewer = await getViewer();
  const t = await getTranslations({ locale, namespace: "nav" });
  const platformRole = viewer ? await getPlatformRole() : null;

  const items: NavItem[] = viewer
    ? [
        { href: "/account", label: t("account") },
        ...(canSeeDashboard(viewer)
          ? [{ href: "/dashboard", label: t("dashboard") } satisfies NavItem]
          : []),
        { href: "/bookings", label: t("bookings") },
        { href: "/favorites", label: t("favorites") },
        ...(platformRole ? [{ href: "/admin", label: t("admin") } satisfies NavItem] : []),
      ]
    : [
        { href: "/sign-in", label: t("signIn") },
        { href: "/sign-up", label: t("signUp"), primary: true },
      ];

  return (
    <header className="sticky top-0 z-40 px-3 pt-3">
      {/* Floating glass pill (design refresh): content scrolls softly underneath. */}
      <div className="relative container-page flex h-16 items-center gap-1 rounded-full border border-border/80 bg-background/80 shadow-sm backdrop-blur-md sm:gap-2">
        <Link
          href="/"
          aria-label={t("home")}
          className="me-auto inline-flex min-h-11 items-center rounded-lg pe-2"
        >
          <Wordmark tagline={false} />
        </Link>
        <DesktopNav items={items} signedIn={viewer !== null} locale={locale} />
        <LanguageSwitcher />
        <MobileNav items={items} signedIn={viewer !== null} locale={locale} />
      </div>
    </header>
  );
}
