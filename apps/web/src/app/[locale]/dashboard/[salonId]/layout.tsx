import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { pageLocale } from "@/i18n/page-locale";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/require-viewer";
import { getMySalons } from "@/lib/salons";

export default async function SalonDashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; salonId: string }>;
}) {
  const locale = await pageLocale(params);
  const { salonId } = await params;
  const viewer = await requireViewer(locale, `/${locale}/dashboard/${salonId}`);
  const salons = await getMySalons(viewer.id);
  const salon = salons?.find((entry) => entry.id === salonId);
  const t = await getTranslations({ locale, namespace: "dashboard" });

  if (!salon) {
    return <>{children}</>;
  }

  const links = [
    ["overview", "overview"],
    ["profile", "profile"],
    ["services", "services"],
    ["staff", "staff"],
    ["hours", "hours"],
    ["calendar", "calendar"],
    ["customers", "customers"],
    ["statistics", "statistics"],
    ["settings", "settings"],
  ] as const;

  return (
    <>
      <PageHeader title={salon.name} lead={t("salonDashboard.lead", { role: salon.role })} />
      <div className="container-page grid gap-6 py-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:py-10">
        <aside>
          <nav
            aria-label={t("salonDashboard.navigationLabel")}
            className="rounded-2xl border border-border bg-surface p-2 lg:sticky lg:top-24"
          >
            <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
              {links.map(([slug, key]) => (
                <li key={slug}>
                  <Link
                    href={
                      slug === "overview"
                        ? `/dashboard/${salonId}`
                        : `/dashboard/${salonId}/${slug}`
                    }
                    className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                  >
                    {t(`salonDashboard.${key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <main id="salon-dashboard-content" className="min-w-0">
          {children}
        </main>
      </div>
    </>
  );
}
