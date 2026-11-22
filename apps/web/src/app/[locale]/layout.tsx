import { directionOf, LOCALES } from "@salonix/validation";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { pageLocale } from "@/i18n/page-locale";
import { publicEnv } from "@/lib/env";
import { fontVariables } from "../fonts";
import "../globals.css";

export const viewport: Viewport = {
  themeColor: "#fdfaf6",
  colorScheme: "light",
};

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "metadata" });
  const tCommon = await getTranslations({ locale, namespace: "common" });
  return {
    metadataBase: new URL(publicEnv().siteUrl),
    title: { default: t("title"), template: `%s · ${tCommon("brand")}` },
    description: t("description"),
    applicationName: tCommon("brand"),
    alternates: {
      languages: Object.fromEntries(LOCALES.map((value) => [value, `/${value}`])),
    },
    openGraph: { siteName: tCommon("brand"), type: "website", locale },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "common" });

  // suppressHydrationWarning: browser extensions add attributes to <html>/<body> before React
  // loads; this only ignores attribute differences on these two elements.
  return (
    <html
      lang={locale}
      dir={directionOf(locale)}
      className={fontVariables}
      suppressHydrationWarning
    >
      <body
        className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased"
        suppressHydrationWarning
      >
        <a
          href="#main"
          className="sr-only rounded-full bg-primary font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:px-5 focus:py-3"
        >
          {t("skipToContent")}
        </a>
        <NextIntlClientProvider>
          <SiteHeader locale={locale} />
          <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
            {children}
          </main>
          <SiteFooter locale={locale} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
