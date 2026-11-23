import "server-only";
import { parseSearchParams, type SearchFilters, type SearchParamName } from "@salonix/domain";
import type { Locale } from "@salonix/validation";
import type { SearchArgs } from "@/lib/marketplace";
import {
  getNeighborhoods,
  getSearchOptions,
  type CityOption,
  type SearchOptions,
} from "@/lib/reference-data";
import { dropUnknownSlugs } from "@/lib/search";

export interface ResolvedSearch {
  options: SearchOptions;
  filters: SearchFilters;
  /** URL parameters that were dropped (malformed or unknown), for the MKT-12 notice. */
  invalid: SearchParamName[];
  neighborhoods: CityOption[];
  args: SearchArgs;
}

type RawParams = URLSearchParams | Record<string, string | string[] | undefined>;

/**
 * Turns search URL parameters into `search_salons` arguments: syntax via `parseSearchParams`,
 * then slugs against the reference data (unknown ones are dropped with a notice, never an
 * error). Returns null when the reference data cannot be loaded.
 */
export async function resolveSearch(
  locale: Locale,
  raw: RawParams,
): Promise<ResolvedSearch | null> {
  const options = await getSearchOptions(locale);
  if (!options) return null;
  const { filters, invalid } = dropUnknownSlugs(parseSearchParams(raw), {
    cities: options.citiesBySlug,
    salonCategories: new Set(options.salonCategories.map((c) => c.slug)),
    serviceCategories: new Set(options.serviceCategories.map((c) => c.slug)),
  });

  const city = filters.city ? options.citiesBySlug.get(filters.city) : undefined;
  const neighborhoods = city ? await getNeighborhoods(city.id, locale) : [];
  const neighborhood = filters.neighborhood
    ? neighborhoods.find((n) => n.slug === filters.neighborhood)
    : undefined;
  if (filters.neighborhood && !neighborhood) {
    delete filters.neighborhood;
    if (!invalid.includes("neighborhood")) invalid.push("neighborhood");
  }

  return {
    options,
    filters,
    invalid,
    neighborhoods,
    args: {
      cityId: city?.id,
      neighborhoodId: neighborhood?.id,
      salonCategory: filters.category,
      serviceCategory: filters.service,
      audience: filters.audience,
      query: filters.q,
    },
  };
}
