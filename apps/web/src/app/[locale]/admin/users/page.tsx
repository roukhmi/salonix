import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { setPlatformRoleAction } from "@/actions/admin";
import { EmptyState } from "@/components/marketplace/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pageLocale } from "@/i18n/page-locale";
import { requirePlatformRole } from "@/lib/admin";
import { formatDate } from "@/lib/format";
import { callRpc } from "@/lib/rpc";
import { createClient } from "@/lib/supabase/server";
import { AdminNotice } from "../admin-notice";

interface AdminUserRow {
  id: string;
  email: string | null;
  full_name: string | null;
  account_type: "customer" | "business" | null;
  platform_role: "admin" | "moderator" | null;
  created_at: string;
  last_sign_in_at: string | null;
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/admin/users">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "admin" });
  return { title: t("users.title") };
}

export default async function AdminUsersPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/users">) {
  const locale = await pageLocale(params);
  const { viewer } = await requirePlatformRole(locale, `/${locale}/admin/users`, ["admin"]);
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const t = await getTranslations({ locale, namespace: "admin" });
  const tErrors = await getTranslations({ locale, namespace: "apiErrors" });

  const result = await callRpc<AdminUserRow[]>(await createClient(), "admin_list_users", {
    p_query: search.length >= 2 ? search : null,
  });
  const users = result.ok ? result.data : [];

  return (
    <section aria-labelledby="users-title" className="space-y-5">
      <AdminNotice locale={locale} notice={query.notice} error={query.error} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="users-title" className="text-display-md font-semibold">
          {t("users.title")}
        </h2>
        <form className="flex items-end gap-2" method="get" role="search">
          <label className="space-y-1 text-sm font-medium">
            <span className="block">{t("users.searchLabel")}</span>
            <Input name="q" defaultValue={search} minLength={2} maxLength={100} type="search" />
          </label>
          <Button type="submit" variant="secondary">
            {t("users.search")}
          </Button>
        </form>
      </div>

      {!result.ok ? (
        <p role="alert" className="text-destructive">
          {tErrors(result.code)}
        </p>
      ) : users.length === 0 ? (
        <EmptyState title={t("users.empty")} />
      ) : (
        <ul className="grid gap-3" data-testid="admin-users">
          {users.map((user, index) => (
            <li
              key={user.id}
              className="animate-rise"
              style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
              data-user={user.email ?? user.id}
            >
              <Card>
                <CardContent className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{user.full_name || t("users.noName")}</p>
                    <p className="truncate text-sm text-muted-foreground" dir="ltr">
                      {user.email}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("users.joined", {
                        date: formatDate(user.created_at, locale, { dateStyle: "medium" }),
                      })}
                    </p>
                  </div>
                  {user.platform_role ? (
                    <Badge tone="success">{t(`users.roles.${user.platform_role}`)}</Badge>
                  ) : null}
                  {user.id === viewer.id ? (
                    <span className="text-sm text-muted-foreground">{t("users.you")}</span>
                  ) : (
                    <form action={setPlatformRoleAction} className="flex items-center gap-2">
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="userId" value={user.id} />
                      <select
                        name="role"
                        defaultValue={user.platform_role ?? "none"}
                        aria-label={t("users.roleFor", { name: user.email ?? user.id })}
                        className="min-h-11 rounded-xl border border-input bg-surface px-3"
                      >
                        <option value="none">{t("users.roles.none")}</option>
                        <option value="moderator">{t("users.roles.moderator")}</option>
                        <option value="admin">{t("users.roles.admin")}</option>
                      </select>
                      <Button type="submit" variant="secondary">
                        {t("users.saveRole")}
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
