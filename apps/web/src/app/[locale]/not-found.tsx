import { useTranslations } from "next-intl";
import { StatusView } from "@/components/errors/status-view";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** Localized 404 for unknown URLs under a locale (ERR-09). */
export default function LocaleNotFound() {
  const t = useTranslations("errors");
  return (
    <StatusView
      code="404"
      title={t("notFoundTitle")}
      description={t("notFoundText")}
      action={
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          {t("notFoundCta")}
        </Link>
      }
    />
  );
}
