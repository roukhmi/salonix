"use client";

import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type AdminSection = "overview" | "salons" | "reviews" | "reports" | "users" | "audit";

const HREFS: Record<AdminSection, string> = {
  overview: "/admin",
  salons: "/admin/salons",
  reviews: "/admin/reviews",
  reports: "/admin/reports",
  users: "/admin/users",
  audit: "/admin/audit",
};

/** Section tabs of the admin area; moderators only see the sections they can use. */
export function AdminNav({ sections }: { sections: AdminSection[] }) {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();
  return (
    <nav aria-label={t("label")} className="mt-6 flex gap-2 overflow-x-auto pb-1">
      {sections.map((section) => {
        const href = HREFS[section];
        const current = section === "overview" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={section}
            href={href}
            aria-current={current ? "page" : undefined}
            className={cn(
              buttonVariants({ variant: "secondary", size: "md" }),
              "shrink-0 aria-[current=page]:border-primary aria-[current=page]:bg-primary-soft aria-[current=page]:text-primary",
            )}
          >
            {t(section)}
          </Link>
        );
      })}
    </nav>
  );
}
