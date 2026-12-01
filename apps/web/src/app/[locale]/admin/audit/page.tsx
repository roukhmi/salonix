import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/marketplace/empty-state";
import { pageLocale } from "@/i18n/page-locale";
import { requirePlatformRole } from "@/lib/admin";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

interface AuditRow {
  id: number;
  occurred_at: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/audit">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("audit.title") };
}

/** The latest 100 audit entries (append-only table; admins read everything through RLS). */
export default async function AdminAuditPage({ params }: PageProps<"/[locale]/admin/audit">) {
  const locale = await pageLocale(params);
  await requirePlatformRole(locale, `/${locale}/admin/audit`, ["admin"]);
  const t = await getTranslations({ locale, namespace: "admin" });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id,occurred_at,actor_id,action,entity_type,entity_id")
    .order("occurred_at", { ascending: false })
    .limit(100);
  if (error) console.error("[admin] audit query failed", error.message);
  const rows = (data ?? []) as AuditRow[];

  return (
    <section aria-labelledby="audit-title" className="space-y-5">
      <h2 id="audit-title" className="text-display-md font-semibold">
        {t("audit.title")}
      </h2>
      {rows.length === 0 ? (
        <EmptyState title={t("audit.empty")} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full text-sm" data-testid="admin-audit">
            <thead className="bg-surface-muted text-start">
              <tr>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("audit.when")}
                </th>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("audit.action")}
                </th>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("audit.entity")}
                </th>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("audit.actor")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-surface-muted/60">
                  <td className="p-3 whitespace-nowrap">
                    {formatDate(row.occurred_at, locale, {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </td>
                  <td className="p-3 font-mono" dir="ltr">
                    {row.action}
                  </td>
                  <td className="p-3 font-mono" dir="ltr">
                    {row.entity_type}
                    {row.entity_id ? ` · ${row.entity_id.slice(0, 8)}` : ""}
                  </td>
                  <td className="p-3 font-mono" dir="ltr">
                    {row.actor_id ? row.actor_id.slice(0, 8) : t("audit.system")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
