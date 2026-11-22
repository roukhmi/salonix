import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/** Loading state for signed-in pages while their data arrives. */
export function PageSkeleton() {
  const t = useTranslations("common");
  return (
    <div role="status" aria-live="polite" className="flex-1">
      <span className="sr-only">{t("loading")}</span>
      <div className="border-b border-border bg-surface-muted">
        <div className="container-page space-y-3 py-10 sm:py-12">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </div>
      </div>
      <div className="container-page py-10">
        <div className="space-y-5 rounded-3xl border border-border bg-surface p-6 sm:p-8">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-2/3" />
        </div>
      </div>
    </div>
  );
}
