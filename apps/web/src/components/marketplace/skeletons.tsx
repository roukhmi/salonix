import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

/** Loading state of the results and favourites pages. */
export function SalonGridSkeleton({ withFilters = false }: { withFilters?: boolean }) {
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
      <div
        className={
          withFilters
            ? "container-page grid gap-8 py-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:py-12"
            : "container-page py-10"
        }
      >
        {withFilters ? <Skeleton className="hidden h-96 rounded-2xl lg:block" /> : null}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="overflow-hidden rounded-2xl border border-border bg-surface">
              <Skeleton className="aspect-[16/9] rounded-none" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-4 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Loading state of the salon page and the booking flow. */
export function SalonPageSkeleton() {
  const t = useTranslations("common");
  return (
    <div role="status" aria-live="polite" className="flex-1">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-48 rounded-none sm:h-64" />
      <div className="container-page space-y-4 py-8">
        <Skeleton className="size-24 rounded-3xl" />
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-5 w-56" />
        <div className="grid gap-4 pt-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/** Loading state of the bookings and notifications lists. */
export function ListSkeleton() {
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
      <div className="container-page space-y-4 py-10">
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-32 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
