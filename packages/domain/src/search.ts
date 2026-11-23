/**
 * Marketplace search URL parameters (docs/database/phase-3-contracts.md §5). Parsing never throws:
 * invalid values are dropped and listed in `invalid` so the page can show a notice (MKT-12).
 * Whether a slug exists is checked by the server (`INVALID_FILTER`).
 */
export const SEARCH_AUDIENCES = ["men", "women", "unisex"] as const;
export type SearchAudience = (typeof SEARCH_AUDIENCES)[number];

export const SEARCH_PAGE_SIZE = 20;
/** `search_salons` accepts offsets up to 1000, i.e. 51 pages of 20; the UI stops at 50. */
export const SEARCH_MAX_PAGE = 50;

export interface SearchFilters {
  city?: string;
  neighborhood?: string;
  category?: string;
  service?: string;
  audience?: SearchAudience;
  q?: string;
  page: number;
}

export type SearchParamName = Exclude<keyof SearchFilters, never>;

export interface ParsedSearch {
  filters: SearchFilters;
  /** Parameters present in the URL but dropped because their value was invalid. */
  invalid: SearchParamName[];
}

type RawParams = URLSearchParams | Record<string, string | string[] | undefined>;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_PARAMS = ["city", "neighborhood", "category", "service"] as const;

function firstValue(params: RawParams, name: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(name) ?? undefined;
  const value = params[name];
  return Array.isArray(value) ? value[0] : value;
}

export function parseSearchParams(params: RawParams): ParsedSearch {
  const filters: SearchFilters = { page: 1 };
  const invalid: SearchParamName[] = [];

  for (const name of SLUG_PARAMS) {
    const raw = firstValue(params, name)?.trim().toLowerCase();
    if (raw === undefined || raw === "") continue;
    if (raw.length <= 60 && SLUG.test(raw)) filters[name] = raw;
    else invalid.push(name);
  }
  if (filters.neighborhood && !filters.city) {
    delete filters.neighborhood;
    invalid.push("neighborhood");
  }

  const audience = firstValue(params, "audience")?.trim();
  if (audience) {
    if ((SEARCH_AUDIENCES as readonly string[]).includes(audience)) {
      filters.audience = audience as SearchAudience;
    } else {
      invalid.push("audience");
    }
  }

  const q = firstValue(params, "q")?.replace(/\s+/g, " ").trim();
  if (q) {
    if (q.length >= 2 && q.length <= 60) filters.q = q;
    else invalid.push("q");
  }

  const page = firstValue(params, "page")?.trim();
  if (page) {
    const value = /^\d{1,3}$/.test(page) ? Number(page) : Number.NaN;
    if (value >= 1 && value <= SEARCH_MAX_PAGE) filters.page = value;
    else invalid.push("page");
  }

  return { filters, invalid };
}

/** Canonical URL parameters for `filters` (stable order, defaults omitted). */
export function searchParamsFromFilters(filters: Partial<SearchFilters>): URLSearchParams {
  const params = new URLSearchParams();
  for (const name of ["city", "neighborhood", "category", "service", "audience", "q"] as const) {
    const value = filters[name];
    if (value) params.set(name, value);
  }
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  return params;
}

/** `search_salons` offset for a 1-based page. */
export function searchOffset(page: number): number {
  return (Math.min(Math.max(Math.trunc(page), 1), SEARCH_MAX_PAGE) - 1) * SEARCH_PAGE_SIZE;
}
