import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { moderateReviewAction } from "@/actions/admin";
import { EmptyState } from "@/components/marketplace/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { pageLocale } from "@/i18n/page-locale";
import { requirePlatformRole } from "@/lib/admin";
import { formatDate, formatNumber } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminNotice } from "../admin-notice";

const STATUSES = ["published", "flagged", "hidden"] as const;
type ReviewStatus = (typeof STATUSES)[number];

interface AdminReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  reviewer_name: string | null;
  status: ReviewStatus;
  created_at: string;
  salon: { name: string } | null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/reviews">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("reviews.title") };
}

export default async function AdminReviewsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/reviews">) {
  const locale = await pageLocale(params);
  await requirePlatformRole(locale, `/${locale}/admin/reviews`);
  const query = await searchParams;
  const status = (STATUSES as readonly unknown[]).includes(query.status)
    ? (query.status as ReviewStatus)
    : null;
  const t = await getTranslations({ locale, namespace: "admin" });

  const supabase = await createClient();
  let request = supabase
    .from("reviews")
    .select("id,rating,comment,reviewer_name,status,created_at,salon:salons(name)")
    .order("created_at", { ascending: false })
    .limit(50);
  if (status) request = request.eq("status", status);
  const { data, error } = await request;
  if (error) console.error("[admin] reviews query failed", error.message);
  const reviews = (data ?? []) as unknown as AdminReviewRow[];

  return (
    <section aria-labelledby="reviews-title" className="space-y-5">
      <AdminNotice locale={locale} notice={query.notice} error={query.error} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="reviews-title" className="text-display-md font-semibold">
          {t("reviews.title")}
        </h2>
        <form className="flex items-end gap-2" method="get">
          <label className="space-y-1 text-sm font-medium">
            <span className="block">{t("filterStatus")}</span>
            <select
              name="status"
              defaultValue={status ?? ""}
              className="min-h-11 rounded-xl border border-input bg-surface px-3"
            >
              <option value="">{t("all")}</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t(`reviews.statuses.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="secondary">
            {t("apply")}
          </Button>
        </form>
      </div>

      {reviews.length === 0 ? (
        <EmptyState title={t("reviews.empty")} />
      ) : (
        <ul className="grid gap-3" data-testid="admin-reviews">
          {reviews.map((review, index) => (
            <li
              key={review.id}
              className="animate-rise"
              style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
              data-review={review.id}
            >
              <Card className="transition-shadow duration-200 hover:shadow-soft">
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{review.salon?.name ?? t("unknownSalon")}</h3>
                    <span className="text-sm text-muted-foreground">
                      {t("reviews.rating", { rating: formatNumber(review.rating, locale) })}
                    </span>
                    <Badge
                      tone={
                        review.status === "published"
                          ? "success"
                          : review.status === "flagged"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {t(`reviews.statuses.${review.status}`)}
                    </Badge>
                    <span className="ms-auto text-sm text-muted-foreground">
                      {formatDate(review.created_at, locale, { dateStyle: "medium" })}
                    </span>
                  </div>
                  {review.comment ? <p>{review.comment}</p> : null}
                  <p className="text-sm text-muted-foreground">
                    {review.reviewer_name ?? t("reviews.anonymous")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {STATUSES.filter((value) => value !== review.status).map((value) => (
                      <form key={value} action={moderateReviewAction}>
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="reviewId" value={review.id} />
                        <input type="hidden" name="status" value={value} />
                        <Button
                          type="submit"
                          variant={value === "hidden" ? "primary" : "secondary"}
                        >
                          {t(`reviews.actions.${value}`)}
                        </Button>
                      </form>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
