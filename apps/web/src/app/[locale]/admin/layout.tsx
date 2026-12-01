import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { pageLocale } from "@/i18n/page-locale";
import { requirePlatformRole } from "@/lib/admin";
import { AdminNav, type AdminSection } from "./admin-nav";

const MODERATOR_SECTIONS: AdminSection[] = ["overview", "reviews", "reports"];
const ADMIN_SECTIONS: AdminSection[] = [
  "overview",
  "salons",
  "reviews",
  "reports",
  "users",
  "audit",
];

/** Platform staff only (others get a 404 — SEC-E2E-03), checked before anything streams. */
export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await pageLocale(params);
  const { role } = await requirePlatformRole(locale, `/${locale}/admin`);
  const t = await getTranslations({ locale, namespace: "admin" });

  return (
    <>
      <PageHeader title={t("title")} lead={t(`lead.${role}`)}>
        <AdminNav sections={role === "admin" ? ADMIN_SECTIONS : MODERATOR_SECTIONS} />
      </PageHeader>
      <div className="container-page animate-rise py-10 lg:py-14">{children}</div>
    </>
  );
}
