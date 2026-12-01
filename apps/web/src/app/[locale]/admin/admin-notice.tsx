import { isApiErrorCode } from "@salonix/api";
import type { Locale } from "@salonix/validation";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";

/** Result of the last admin action (`?notice=ok` or `?error=<ApiErrorCode>`). */
export async function AdminNotice({
  locale,
  notice,
  error,
}: {
  locale: Locale;
  notice: unknown;
  error: unknown;
}) {
  const t = await getTranslations({ locale, namespace: "admin" });
  const tErrors = await getTranslations({ locale, namespace: "apiErrors" });
  if (notice === "ok") {
    return (
      <Alert tone="success" className="mb-6">
        {t("saved")}
      </Alert>
    );
  }
  if (typeof error === "string") {
    return (
      <Alert tone="error" className="mb-6">
        {isApiErrorCode(error) ? tErrors(error) : tErrors("UNKNOWN")}
      </Alert>
    );
  }
  return null;
}
