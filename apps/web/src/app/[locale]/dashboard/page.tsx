import { MAX_SALON_CATEGORIES, type Locale } from "@salonix/validation";
import { Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { pageLocale } from "@/i18n/page-locale";
import { formatDate, formatNumber, isolate } from "@/lib/format";
import { getSalonFormOptions } from "@/lib/reference-data";
import { requireViewer } from "@/lib/require-viewer";
import { getMySalons, type MySalon, type SalonStatus } from "@/lib/salons";
import { CreateSalonForm } from "./create-salon-form";

const STATUS_TONE: Record<SalonStatus, "warning" | "success" | "danger"> = {
  draft: "warning",
  published: "success",
  suspended: "danger",
};

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/dashboard">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("title") };
}

export default async function DashboardPage({
  params,
  searchParams,
}: PageProps<"/[locale]/dashboard">) {
  const locale = await pageLocale(params);
  const viewer = await requireViewer(locale, `/${locale}/dashboard`);
  const { created } = await searchParams;
  const t = await getTranslations({ locale, namespace: "dashboard" });
  const tErrors = await getTranslations({ locale, namespace: "formErrors" });
  const salons = await getMySalons(viewer.id);
  const createdSalon = salons?.find((salon) => salon.id === created);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <div className="container-page py-10 lg:py-14">
        {salons === null ? (
          <Alert tone="error">{tErrors("generic")}</Alert>
        ) : salons.length > 0 ? (
          <section aria-labelledby="salons-title" className="space-y-5">
            {createdSalon ? (
              <Alert tone="success" data-testid="salon-created">
                {t("created", { name: isolate(createdSalon.name) })}
              </Alert>
            ) : null}
            <h2 id="salons-title" className="text-display-lg font-semibold">
              {t("salonsTitle")}
            </h2>
            <ul className="grid gap-4 md:grid-cols-2" data-testid="salon-list">
              {salons.map((salon) => (
                <SalonCard key={salon.id} salon={salon} locale={locale} />
              ))}
            </ul>
          </section>
        ) : (
          <CreateSalonSection locale={locale} />
        )}
      </div>
    </>
  );
}

async function SalonCard({ salon, locale }: { salon: MySalon; locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "dashboard" });
  const tSalon = await getTranslations({ locale, namespace: "salon" });
  const tWorkspace = await getTranslations({ locale, namespace: "dashboard.workspace" });
  return (
    <li
      data-testid="salon-card"
      className="rounded-2xl border border-border bg-surface p-6 shadow-soft"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Store aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-xl font-semibold break-words">{salon.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("salonRole", { role: tSalon(`role.${salon.role}`) })}
            </p>
          </div>
        </div>
        <Badge tone={STATUS_TONE[salon.status]} data-testid="salon-status">
          {tSalon(`status.${salon.status}`)}
        </Badge>
      </div>
      {salon.status === "draft" ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("draftNote")}</p>
      ) : null}
      {salon.createdAt ? (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="salon-created-on">
          {t("salonCreatedOn", { date: formatDate(salon.createdAt, locale) })}
        </p>
      ) : null}
      <Link
        className={`${buttonVariants({ variant: "secondary" })} mt-5 w-full`}
        href={`/${locale}/dashboard/${salon.id}`}
      >
        {tWorkspace("openDashboard")}
      </Link>
    </li>
  );
}

async function CreateSalonSection({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "dashboard.createSalon" });
  const options = await getSalonFormOptions(locale);
  return (
    <section
      aria-labelledby="create-salon-title"
      className="mx-auto max-w-3xl rounded-3xl border border-border bg-surface p-6 shadow-soft sm:p-8"
    >
      <h2 id="create-salon-title" className="text-display-lg font-semibold">
        {t("title")}
      </h2>
      <p className="mt-2 text-muted-foreground">{t("lead")}</p>
      {options && options.regions.length > 0 && options.categories.length > 0 ? (
        <CreateSalonForm
          regions={options.regions}
          categories={options.categories}
          categoriesHint={t("categoriesHint", {
            min: formatNumber(1, locale),
            max: formatNumber(MAX_SALON_CATEGORIES, locale),
          })}
        />
      ) : (
        <Alert tone="error" className="mt-6">
          {t("unavailable")}
        </Alert>
      )}
    </section>
  );
}
