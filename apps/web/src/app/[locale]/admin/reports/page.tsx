import type { Metadata } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { resolveReportAction } from "@/actions/admin";
import { EmptyState } from "@/components/marketplace/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pageLocale } from "@/i18n/page-locale";
import { requirePlatformRole } from "@/lib/admin";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminNotice } from "../admin-notice";

const OPEN = ["open", "reviewing"] as const;
const CLOSED = ["resolved", "dismissed"] as const;
type ReportStatus = (typeof OPEN)[number] | (typeof CLOSED)[number];
type ReportTarget = "salon" | "review" | "user" | "media";

interface ReportRow {
  id: string;
  target_type: ReportTarget;
  target_id: string;
  reason: "spam" | "inappropriate" | "fake" | "harassment" | "other";
  details: string | null;
  status: ReportStatus;
  resolution_note: string | null;
  created_at: string;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/reports">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("reports.title") };
}

export default async function AdminReportsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/reports">) {
  const locale = await pageLocale(params);
  await requirePlatformRole(locale, `/${locale}/admin/reports`);
  const query = await searchParams;
  const closed = query.view === "closed";
  const t = await getTranslations({ locale, namespace: "admin" });
  const tReport = await getTranslations({ locale, namespace: "report" });

  const supabase = await createClient();
  // content_reports (Phase 6) is queried untyped until the generated types include it.
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from("content_reports")
    .select("id,target_type,target_id,reason,details,status,resolution_note,created_at")
    .in("status", closed ? [...CLOSED] : [...OPEN])
    .order("created_at", { ascending: closed ? false : true })
    .limit(50);
  if (error) console.error("[admin] reports query failed", error.message);
  const reports = (data ?? []) as ReportRow[];

  // Context for the moderator: the reported salon's name or review text (RLS-visible only).
  const ids = (type: ReportTarget) =>
    reports.filter((report) => report.target_type === type).map((report) => report.target_id);
  const [salons, reviews] = await Promise.all([
    ids("salon").length
      ? supabase.from("salons").select("id,name").in("id", ids("salon"))
      : Promise.resolve({ data: [] }),
    ids("review").length
      ? supabase.from("reviews").select("id,comment,status").in("id", ids("review"))
      : Promise.resolve({ data: [] }),
  ]);
  const context = new Map<string, string>();
  for (const salon of (salons.data ?? []) as { id: string; name: string }[]) {
    context.set(salon.id, salon.name);
  }
  for (const review of (reviews.data ?? []) as { id: string; comment: string | null }[]) {
    context.set(review.id, review.comment ?? t("reports.noComment"));
  }

  return (
    <section aria-labelledby="reports-title" className="space-y-5">
      <AdminNotice locale={locale} notice={query.notice} error={query.error} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="reports-title" className="text-display-md font-semibold">
          {t("reports.title")}
        </h2>
        <nav aria-label={t("reports.viewLabel")} className="flex gap-2">
          <a
            href={`/${locale}/admin/reports`}
            aria-current={closed ? undefined : "page"}
            className="rounded-full px-4 py-2 text-sm font-semibold aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
          >
            {t("reports.viewOpen")}
          </a>
          <a
            href={`/${locale}/admin/reports?view=closed`}
            aria-current={closed ? "page" : undefined}
            className="rounded-full px-4 py-2 text-sm font-semibold aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary"
          >
            {t("reports.viewClosed")}
          </a>
        </nav>
      </div>

      {reports.length === 0 ? (
        <EmptyState title={closed ? t("reports.emptyClosed") : t("reports.empty")} />
      ) : (
        <ul className="grid gap-3" data-testid="admin-reports">
          {reports.map((report, index) => (
            <li
              key={report.id}
              className="animate-rise"
              style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
              data-report={report.id}
            >
              <Card className="transition-shadow duration-200 hover:shadow-soft">
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={report.status === "open" ? "warning" : "neutral"}>
                      {t(`reports.statuses.${report.status}`)}
                    </Badge>
                    <span className="font-semibold">
                      {t(`reports.targets.${report.target_type}`)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      · {tReport(`reasons.${report.reason}`)}
                    </span>
                    <span className="ms-auto text-sm text-muted-foreground">
                      {formatDate(report.created_at, locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                  <p className="text-sm">
                    {context.get(report.target_id) ?? t("reports.targetUnavailable")}
                  </p>
                  {report.details ? (
                    <p className="rounded-xl bg-surface-muted p-3 text-sm">{report.details}</p>
                  ) : null}
                  {report.resolution_note ? (
                    <p className="text-sm text-muted-foreground">
                      {t("reports.note", { note: report.resolution_note })}
                    </p>
                  ) : null}
                  {closed ? null : (
                    <form
                      action={resolveReportAction}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="reportId" value={report.id} />
                      <Input
                        name="note"
                        maxLength={500}
                        className="w-64"
                        aria-label={t("reports.noteLabel")}
                        placeholder={t("reports.noteLabel")}
                      />
                      {report.status === "open" ? (
                        <Button type="submit" name="status" value="reviewing" variant="secondary">
                          {t("reports.actions.reviewing")}
                        </Button>
                      ) : null}
                      <Button type="submit" name="status" value="resolved">
                        {t("reports.actions.resolved")}
                      </Button>
                      <Button type="submit" name="status" value="dismissed" variant="secondary">
                        {t("reports.actions.dismissed")}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
