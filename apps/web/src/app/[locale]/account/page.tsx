import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { pageLocale } from "@/i18n/page-locale";
import { requireViewer } from "@/lib/require-viewer";
import { ProfileForm } from "./profile-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/account">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "account" });
  return { title: t("title") };
}

export default async function AccountPage({
  params,
  searchParams,
}: PageProps<"/[locale]/account">) {
  const locale = await pageLocale(params);
  const viewer = await requireViewer(locale, `/${locale}/account`);
  const { status } = await searchParams;
  const t = await getTranslations({ locale, namespace: "account" });

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <div className="container-page grid gap-8 py-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:py-14">
        <section
          aria-labelledby="profile-title"
          className="rounded-3xl border border-border bg-surface p-6 shadow-soft sm:p-8"
        >
          <h2 id="profile-title" className="text-display-lg font-semibold">
            {t("profileTitle")}
          </h2>
          {status === "password-updated" ? (
            <Alert tone="success" className="mt-5">
              {t("passwordUpdated")}
            </Alert>
          ) : null}
          {status === "saved" ? (
            <Alert tone="success" className="mt-5">
              {t("saved")}
            </Alert>
          ) : null}
          <ProfileForm
            defaults={{
              fullName: viewer.fullName,
              phone: viewer.phone ?? "",
              locale: viewer.locale ?? locale,
            }}
          />
        </section>
        <dl className="h-fit space-y-5 rounded-3xl border border-border bg-surface-muted p-6">
          <div>
            <dt className="text-sm font-semibold text-muted-foreground">{t("email")}</dt>
            <dd className="mt-1 font-medium break-all" dir="ltr" data-testid="account-email">
              {viewer.email}
            </dd>
          </div>
          {viewer.accountType ? (
            <div>
              <dt className="text-sm font-semibold text-muted-foreground">{t("accountType")}</dt>
              <dd className="mt-1 font-medium">{t(`accountTypes.${viewer.accountType}`)}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    </>
  );
}
