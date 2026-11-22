import type { Locale } from "@salonix/validation";
import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/wordmark";
import { formatYear } from "@/lib/format";

export async function SiteFooter({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "common" });
  return (
    <footer className="inverse bg-inverse text-inverse-foreground">
      <div className="container-page flex flex-col gap-4 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Wordmark inverse />
          <p className="text-sm text-inverse-muted">{t("tagline")}</p>
        </div>
        <p className="text-sm text-inverse-muted" data-testid="copyright">
          {t("copyright", { year: formatYear(new Date(), locale) })}
        </p>
      </div>
    </footer>
  );
}
