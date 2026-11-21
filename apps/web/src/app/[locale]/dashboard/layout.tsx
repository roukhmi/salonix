import type { ReactNode } from "react";
import { pageLocale } from "@/i18n/page-locale";
import { requireViewer } from "@/lib/require-viewer";

/** Auth gate before any streaming starts, so the redirect is a real HTTP redirect. */
export default async function DashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await pageLocale(params);
  await requireViewer(locale, `/${locale}/dashboard`);
  return children;
}
