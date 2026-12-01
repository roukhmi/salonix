import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { setSalonSuspendedAction, setSalonVerifiedAction } from "@/actions/admin";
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

const STATUSES = ["published", "draft", "suspended"] as const;
type SalonStatus = (typeof STATUSES)[number];

interface AdminSalonRow {
  id: string;
  name: string;
  slug: string;
  status: SalonStatus;
  is_verified: boolean;
  suspension_reason: string | null;
  created_at: string;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/salons">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("salons.title") };
}

export default async function AdminSalonsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/salons">) {
  const locale = await pageLocale(params);
  await requirePlatformRole(locale, `/${locale}/admin/salons`, ["admin"]);
  const query = await searchParams;
  const status = (STATUSES as readonly unknown[]).includes(query.status)
    ? (query.status as SalonStatus)
    : null;
  const t = await getTranslations({ locale, namespace: "admin" });
  const tSalon = await getTranslations({ locale, namespace: "salon" });

  const supabase = await createClient();
  let request = supabase
    .from("salons")
    .select("id,name,slug,status,is_verified,suspension_reason,created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (status) request = request.eq("status", status);
  const { data, error } = await request;
  if (error) console.error("[admin] salons query failed", error.message);
  const salons = (data ?? []) as AdminSalonRow[];

  return (
    <section aria-labelledby="salons-title" className="space-y-5">
      <AdminNotice locale={locale} notice={query.notice} error={query.error} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="salons-title" className="text-display-md font-semibold">
          {t("salons.title")}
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
                  {tSalon(`status.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="secondary">
            {t("apply")}
          </Button>
        </form>
      </div>

      {salons.length === 0 ? (
        <EmptyState title={t("salons.empty")} />
      ) : (
        <ul className="grid gap-3" data-testid="admin-salons">
          {salons.map((salon, index) => (
            <li
              key={salon.id}
              className="animate-rise"
              style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
              data-salon={salon.slug}
            >
              <Card className="transition-shadow duration-200 hover:shadow-soft">
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">{salon.name}</h3>
                    <Badge
                      tone={
                        salon.status === "published"
                          ? "success"
                          : salon.status === "suspended"
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {tSalon(`status.${salon.status}`)}
                    </Badge>
                    {salon.is_verified ? (
                      <Badge tone="success">{t("salons.verified")}</Badge>
                    ) : null}
                    <span className="ms-auto text-sm text-muted-foreground">
                      {formatDate(salon.created_at, locale, { dateStyle: "medium" })}
                    </span>
                  </div>
                  {salon.suspension_reason ? (
                    <p className="text-sm">
                      {t("salons.suspendedFor", { reason: salon.suspension_reason })}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={setSalonVerifiedAction}>
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="salonId" value={salon.id} />
                      <input
                        type="hidden"
                        name="verified"
                        value={salon.is_verified ? "false" : "true"}
                      />
                      <Button type="submit" variant="secondary">
                        {salon.is_verified ? t("salons.unverify") : t("salons.verify")}
                      </Button>
                    </form>
                    {salon.status === "suspended" ? (
                      <form action={setSalonSuspendedAction}>
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="salonId" value={salon.id} />
                        <input type="hidden" name="suspended" value="false" />
                        <Button type="submit">{t("salons.unsuspend")}</Button>
                      </form>
                    ) : (
                      <form
                        action={setSalonSuspendedAction}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="salonId" value={salon.id} />
                        <input type="hidden" name="suspended" value="true" />
                        <Input
                          name="reason"
                          required
                          maxLength={500}
                          className="w-64"
                          aria-label={t("salons.reasonFor", { name: salon.name })}
                          placeholder={t("salons.reasonPlaceholder")}
                        />
                        <Button type="submit" variant="secondary">
                          {t("salons.suspend")}
                        </Button>
                      </form>
                    )}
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
