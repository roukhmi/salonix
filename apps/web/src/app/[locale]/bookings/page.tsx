import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/marketplace/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { pageLocale } from "@/i18n/page-locale";
import { formatDate, formatNumber } from "@/lib/format";
import { myBookings } from "@/lib/marketplace";
import { stagger } from "@/lib/motion";
import { requireViewer } from "@/lib/require-viewer";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/bookings">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "bookings" });
  return { title: t("title") };
}

export default async function BookingsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/bookings">) {
  const locale = await pageLocale(params);
  await requireViewer(locale, `/${locale}/bookings`);
  const t = await getTranslations({ locale, namespace: "bookings" });
  const tStatus = await getTranslations({
    locale,
    namespace: "dashboard.workspace.bookingStatuses",
  });
  const { scope: rawScope } = await searchParams;
  const scope = rawScope === "past" ? "past" : "upcoming";
  const result = await myBookings(scope, 1);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")}>
        <nav aria-label={scope === "past" ? t("past") : t("upcoming")} className="mt-5 flex gap-2">
          <a
            href={`/${locale}/bookings?scope=upcoming`}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            aria-current={scope === "upcoming" ? "page" : undefined}
          >
            {t("upcoming")}
          </a>
          <a
            href={`/${locale}/bookings?scope=past`}
            className="rounded-full border px-4 py-2 text-sm font-semibold"
            aria-current={scope === "past" ? "page" : undefined}
          >
            {t("past")}
          </a>
        </nav>
      </PageHeader>
      <div className="container-page py-10 lg:py-14">
        {!result.ok ? (
          <EmptyState title={t("unavailable")} />
        ) : result.data.length === 0 ? (
          <EmptyState title={scope === "past" ? t("emptyPast") : t("emptyUpcoming")} />
        ) : (
          <ul className="grid gap-4" data-testid="booking-list">
            {result.data.slice(0, 20).map((booking, index) => (
              <li key={booking.id} className="animate-rise" style={stagger(index)}>
                <Card>
                  <CardContent className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-semibold">{booking.salon_name}</h2>
                        <Badge
                          tone={
                            booking.status === "confirmed"
                              ? "success"
                              : booking.status === "pending"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {tStatus(booking.status)}
                        </Badge>
                      </div>
                      <p className="mt-2 text-muted-foreground">
                        {formatDate(booking.start_at, locale, {
                          dateStyle: "long",
                          timeStyle: "short",
                        })}
                      </p>
                      {booking.services?.length ? (
                        <p className="mt-1 text-sm">{booking.services.join(" · ")}</p>
                      ) : null}
                    </div>
                    {booking.total_price_minor !== null ? (
                      <p className="font-semibold">
                        {formatNumber(booking.total_price_minor / 100, locale)} MAD
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
