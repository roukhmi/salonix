import {
  SEARCH_MAX_PAGE,
  SEARCH_PAGE_SIZE,
  searchOffset,
  type ParsedSearch,
  type SearchFilters,
  type SearchParamName,
} from "@salonix/domain";

/** `search_salons` accepts at most 50 rows per call (phase-3-contracts.md §1.1). */
export const SEARCH_MAX_LIMIT = 50;

export interface SearchWindow {
  offset: number;
  limit: number;
}

/**
 * The `search_salons` calls that cover pages 1…`page` ("load more" keeps earlier pages on screen,
 * so reopening `?page=3` shows the first 60 results), in chunks of at most 50 rows.
 */
export function searchWindows(page: number): SearchWindow[] {
  const rows = searchOffset(page) + SEARCH_PAGE_SIZE;
  const windows: SearchWindow[] = [];
  for (let offset = 0; offset < rows; offset += SEARCH_MAX_LIMIT) {
    windows.push({ offset, limit: Math.min(SEARCH_MAX_LIMIT, rows - offset) });
  }
  return windows;
}

/** Whether another page can be loaded after `shown` of `total` results on page `page`. */
export function hasMoreResults(shown: number, total: number, page: number): boolean {
  return shown < total && page < SEARCH_MAX_PAGE;
}

export interface KnownSlugs {
  cities: ReadonlyMap<string, { id: string }>;
  salonCategories: ReadonlySet<string>;
  serviceCategories: ReadonlySet<string>;
}

/**
 * Drops slugs that do not exist in the reference data (MKT-12), so a tampered link shows a notice
 * and results instead of the server's `INVALID_FILTER`. Neighbourhoods are checked separately
 * against the selected city.
 */
export function dropUnknownSlugs(parsed: ParsedSearch, known: KnownSlugs): ParsedSearch {
  const filters: SearchFilters = { ...parsed.filters };
  const invalid: SearchParamName[] = [...parsed.invalid];
  if (filters.city && !known.cities.has(filters.city)) {
    delete filters.city;
    invalid.push("city");
    if (filters.neighborhood) {
      delete filters.neighborhood;
      invalid.push("neighborhood");
    }
  }
  if (filters.category && !known.salonCategories.has(filters.category)) {
    delete filters.category;
    invalid.push("category");
  }
  if (filters.service && !known.serviceCategories.has(filters.service)) {
    delete filters.service;
    invalid.push("service");
  }
  return { filters, invalid: [...new Set(invalid)] };
}

/** Number of active filters (page excluded), shown on the collapsed filter panel. */
export function activeFilterCount(filters: SearchFilters): number {
  return (["city", "neighborhood", "category", "service", "audience", "q"] as const).filter(
    (name) => Boolean(filters[name]),
  ).length;
}
