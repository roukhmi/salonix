"use client";

import type { ApiFailureCode } from "@salonix/api";
import { searchParamsFromFilters, type SearchFilters } from "@salonix/domain";
import { LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { loadMoreSalonsAction } from "@/actions/marketplace";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import type { SearchRow } from "@/lib/marketplace-types";
import { hasMoreResults } from "@/lib/search";
import { cn } from "@/lib/utils";
import { stagger } from "@/lib/motion";
import { SalonCard } from "./salon-card";

/**
 * Search results with "load more" (MKT-10): the next page is appended in place and the URL's
 * `page` is updated, so reloading or coming back shows the same results. Without JavaScript the
 * button is a plain link to the next page. Focus moves to the first new salon.
 */
export function ResultsList({
  initialRows,
  total,
  page: initialPage,
  filters,
  categoryNames,
}: {
  initialRows: SearchRow[];
  total: number;
  page: number;
  filters: SearchFilters;
  categoryNames: Record<string, string>;
}) {
  const t = useTranslations("search");
  const tErrors = useTranslations("apiErrors");
  const locale = useLocale();
  const [rows, setRows] = useState(initialRows);
  const [page, setPage] = useState(initialPage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiFailureCode>();
  const focusIndex = useRef<number | null>(null);
  const links = useRef(new Map<number, HTMLAnchorElement>());
  const query = searchParamsFromFilters({ ...filters, page: 1 }).toString();
  const nextParams = searchParamsFromFilters({ ...filters, page: page + 1 }).toString();
  const more = hasMoreResults(rows.length, total, page);

  useEffect(() => {
    if (focusIndex.current === null) return;
    links.current.get(focusIndex.current)?.focus();
    focusIndex.current = null;
  }, [rows]);

  async function loadMore(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(undefined);
    const nextPage = page + 1;
    const result = await loadMoreSalonsAction({ locale, query, page: nextPage }).catch(() => ({
      ok: false as const,
      code: "UNKNOWN" as const,
    }));
    setLoading(false);
    if (!result.ok) {
      setError(result.code);
      return;
    }
    const known = new Set(rows.map((row) => row.id));
    const added = result.rows.filter((row) => !known.has(row.id));
    focusIndex.current = added.length > 0 ? rows.length : null;
    setRows([...rows, ...added]);
    setPage(nextPage);
    const params = searchParamsFromFilters({ ...filters, page: nextPage }).toString();
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
  }

  return (
    <div className="space-y-6">
      <p
        role="status"
        className="text-sm font-medium text-muted-foreground"
        data-testid="results-count"
      >
        {t("resultsCount", {
          count: total,
          formatted: formatNumber(total, locale),
          shown: formatNumber(rows.length, locale),
        })}
      </p>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="results">
        {rows.map((row, index) => (
          <li key={row.id} className="animate-rise" style={stagger(index)}>
            <SalonCard
              salon={row}
              categoryNames={categoryNames}
              headingLevel="h3"
              linkRef={(node) => {
                if (node) links.current.set(index, node);
                else links.current.delete(index);
              }}
            />
          </li>
        ))}
      </ul>
      {error ? <Alert tone="error">{tErrors(error)}</Alert> : null}
      {more ? (
        <div className="flex justify-center">
          <a
            href={`/${locale}/salons?${nextParams}`}
            onClick={loadMore}
            aria-disabled={loading || undefined}
            data-testid="load-more"
            className={cn(buttonVariants({ variant: "secondary", size: "lg" }))}
          >
            {loading ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
            {loading ? t("loadingMore") : t("loadMore")}
          </a>
        </div>
      ) : null}
    </div>
  );
}
