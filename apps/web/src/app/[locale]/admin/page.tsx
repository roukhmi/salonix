import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { pageLocale } from "@/i18n/page-locale";
import { requirePlatformRole } from "@/lib/admin";
import { formatNumber } from "@/lib/format";
import { callRpc } from "@/lib/rpc";
import { createClient } from "@/lib/supabase/server";

const STATS = [
  "users",
  "salons_published",
  "salons_draft",
  "salons_suspended",
  "bookings_30d",
  "reviews_published",
  "reviews_flagged",
  "reports_open",
] as const;

type Stats = Record<(typeof STATS)[number], number>;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("title") };
}

export default async function AdminOverviewPage({ params }: PageProps<"/[locale]/admin">) {
  const locale = await pageLocale(params);
  await requirePlatformRole(locale, `/${locale}/admin`);
  const t = await getTranslations({ locale, namespace: "admin" });
  const result = await callRpc<Stats>(await createClient(), "admin_platform_stats");

  if (!result.ok) return <Alert tone="error">{t("unavailable")}</Alert>;

  return (
    <section aria-labelledby="stats-title" className="space-y-5">
      <h2 id="stats-title" className="text-display-md font-semibold">
        {t("stats.title")}
      </h2>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="admin-stats">
        {STATS.map((key, index) => (
          <div
            key={key}
            className="animate-rise rounded-2xl border border-border bg-surface p-5 shadow-soft transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            style={{ animationDelay: `${index * 40}ms` }}
          >
            <dt className="text-sm text-muted-foreground">{t(`stats.${key}`)}</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums" data-stat={key}>
              {formatNumber(Number(result.data[key] ?? 0), locale)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
