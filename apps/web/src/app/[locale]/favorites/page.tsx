import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/marketplace/empty-state";
import { SalonCard } from "@/components/marketplace/salon-card";
import { pageLocale } from "@/i18n/page-locale";
import { myFavorites } from "@/lib/marketplace";
import { stagger } from "@/lib/motion";
import { requireViewer } from "@/lib/require-viewer";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/favorites">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "favorites" });
  return { title: t("title") };
}

export default async function FavoritesPage({ params }: PageProps<"/[locale]/favorites">) {
  const locale = await pageLocale(params);
  await requireViewer(locale, `/${locale}/favorites`);
  const t = await getTranslations({ locale, namespace: "favorites" });
  const result = await myFavorites();

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <div className="container-page py-10 lg:py-14">
        {!result.ok ? (
          <EmptyState title={t("emptyTitle")} text={t("emptyText")} />
        ) : result.data.length === 0 ? (
          <EmptyState title={t("emptyTitle")} text={t("emptyText")} />
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {result.data.map((salon, index) => (
              <li key={salon.id} className="animate-rise" style={stagger(index)}>
                <SalonCard salon={salon} categoryNames={{}} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
