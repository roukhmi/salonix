import { TimerOff } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthCard } from "@/components/forms/auth-card";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { getViewer } from "@/lib/viewer";
import { ResetPasswordForm } from "./reset-password-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/reset-password">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.reset" });
  return { title: t("title") };
}

/** Reached through the recovery email (/auth/confirm signs the user in first). */
export default async function ResetPasswordPage({
  params,
}: PageProps<"/[locale]/reset-password">) {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.reset" });
  const viewer = await getViewer();

  if (!viewer) {
    return (
      <AuthCard title={t("expiredTitle")}>
        <div className="space-y-5" data-testid="reset-link-expired">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-warning-soft text-warning">
            <TimerOff aria-hidden="true" className="size-6" />
          </span>
          <p className="text-muted-foreground">{t("expiredText")}</p>
          <Link href="/forgot-password" className={buttonVariants({ size: "lg" })}>
            {t("expiredCta")}
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("title")} lead={t("lead")}>
      <ResetPasswordForm />
    </AuthCard>
  );
}
