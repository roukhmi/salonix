import { DEFAULT_LOCALE, directionOf } from "@salonix/validation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { StatusView } from "@/components/errors/status-view";
import { buttonVariants } from "@/components/ui/button";
import { fontVariables } from "./fonts";
import "./globals.css";

/**
 * 404 for URLs that never reach locale routing (e.g. /auth/unknown or a missing file). The
 * root layout is a pass-through, so this page renders its own document, in the default
 * language.
 */
export default async function RootNotFound() {
  const locale = DEFAULT_LOCALE;
  const t = await getTranslations({ locale, namespace: "errors" });
  return (
    <html lang={locale} dir={directionOf(locale)} className={fontVariables}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <main id="main">
          <StatusView
            code="404"
            title={t("notFoundTitle")}
            description={t("notFoundText")}
            action={
              <Link href={`/${locale}`} className={buttonVariants({ size: "lg" })}>
                {t("notFoundCta")}
              </Link>
            }
          />
        </main>
      </body>
    </html>
  );
}
