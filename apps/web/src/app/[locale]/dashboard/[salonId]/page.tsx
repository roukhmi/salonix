import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Store } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pageLocale } from "@/i18n/page-locale";
import { requireViewer } from "@/lib/require-viewer";
import { getMySalons } from "@/lib/salons";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/dashboard/[salonId]">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("title") };
}

export default async function SalonDashboardPage({
  params,
}: PageProps<"/[locale]/dashboard/[salonId]">) {
  const locale = await pageLocale(params);
  const { salonId } = await params;
  const viewer = await requireViewer(locale, `/${locale}/dashboard/${salonId}`);
  const salons = await getMySalons(viewer.id);
  const salon = salons?.find((entry) => entry.id === salonId);
  const t = await getTranslations({ locale, namespace: "dashboard" });

  if (!salon) {
    return <Alert tone="error">{t("salonDashboard.notFound")}</Alert>;
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>{t("salonDashboard.publication")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="font-semibold">{t(`salonDashboard.statuses.${salon.status}`)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("salonDashboard.appointments")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">{t("salonDashboard.comingSoon")}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("salonDashboard.customers")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">{t("salonDashboard.comingSoon")}</p>
        </CardContent>
      </Card>
      <Card className="sm:col-span-2 xl:col-span-3">
        <CardHeader>
          <CardTitle>{t("salonDashboard.setup")}</CardTitle>
        </CardHeader>
        <CardContent className="flex items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Store aria-hidden="true" />
          </span>
          <p className="text-muted-foreground">{t("salonDashboard.setupText")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
