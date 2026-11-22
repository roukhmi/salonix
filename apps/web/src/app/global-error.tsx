"use client";

import { LOCALES, type Locale } from "@salonix/validation";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import "./globals.css";

const CATALOGUES: Record<Locale, typeof en> = { ar, fr, en };

/**
 * Last-resort error page, used only when the locale layout itself fails. No translation
 * provider is available here, so it shows the message from each catalogue.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fr" dir="ltr">
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <main className="container-page flex min-h-dvh flex-col items-center justify-center gap-8 py-16 text-center">
          {LOCALES.map((locale) => (
            <section key={locale} lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
              <h1 className="text-2xl font-semibold">{CATALOGUES[locale].errors.boundaryTitle}</h1>
              <p className="mt-2 text-muted-foreground">{CATALOGUES[locale].errors.boundaryText}</p>
            </section>
          ))}
          <button
            type="button"
            onClick={reset}
            className="min-h-11 rounded-full bg-primary px-6 font-semibold text-primary-foreground"
          >
            {LOCALES.map((locale) => CATALOGUES[locale].errors.retry).join(" · ")}
          </button>
        </main>
      </body>
    </html>
  );
}
