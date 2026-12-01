import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/marketplace/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { pageLocale } from "@/i18n/page-locale";
import { myNotifications } from "@/lib/notifications";
import { requireViewer } from "@/lib/require-viewer";
import { MarkReadButton } from "./mark-read-button";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/notifications">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "notifications" });
  return { title: t("title") };
}

export default async function NotificationsPage({ params }: PageProps<"/[locale]/notifications">) {
  const locale = await pageLocale(params);
  await requireViewer(locale, `/${locale}/notifications`);
  const t = await getTranslations({ locale, namespace: "notifications" });
  const notifications = await myNotifications(1);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <div className="container-page py-10 lg:py-14">
        {!notifications ? (
          <EmptyState title={t("unavailable")} />
        ) : notifications.items.length === 0 ? (
          <EmptyState title={t("empty")} />
        ) : (
          <div className="space-y-4">
            {notifications.items.some((item) => !item.readAt) ? (
              <div className="flex justify-end">
                <MarkReadButton id="all" />
              </div>
            ) : null}
            <ul className="grid gap-3" data-testid="notification-list">
              {notifications.items.map((item, index) => (
                <li
                  key={item.id}
                  data-read={item.readAt ? "true" : "false"}
                  className="animate-rise"
                  style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}
                >
                  <Card>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold">{item.payload.salon_name ?? item.type}</p>
                        {item.payload.start_local ? (
                          <p className="mt-1 text-sm text-muted-foreground" dir="ltr">
                            {item.payload.start_local}
                          </p>
                        ) : null}
                      </div>
                      {item.readAt ? null : <MarkReadButton id={item.id} />}
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
