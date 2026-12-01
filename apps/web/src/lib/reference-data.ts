import "server-only";
import { INTL_LOCALES, type Locale } from "@salonix/validation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** Rows of the trilingual reference tables (regions, cities, categories). */
interface Named {
  name_ar: string;
  name_fr: string;
  name_en: string;
}

interface RegionRow extends Named {
  id: string;
  code: string;
  sort_order: number | null;
}

interface CityRow extends Named {
  id: string;
  region_id: string;
  slug: string;
}

interface CategoryRow extends Named {
  id: string;
  slug: string;
  sort_order: number | null;
}

export interface NamedOption {
  id: string;
  name: string;
}

export interface RegionWithCities extends NamedOption {
  cities: NamedOption[];
}

/** The name of a reference row in the active language. */
export function nameIn(row: Named, locale: Locale): string {
  return row[`name_${locale}`];
}

function byName(locale: Locale) {
  const collator = new Intl.Collator(INTL_LOCALES[locale]);
  return (a: NamedOption, b: NamedOption) => collator.compare(a.name, b.name);
}

/** Regions in their documented order, each with its cities sorted by name; empty regions dropped. */
function groupCities(regions: RegionRow[], cities: CityRow[], locale: Locale): RegionWithCities[] {
  const sorted = [...regions].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.code.localeCompare(b.code),
  );
  return sorted
    .map((region) => ({
      id: region.id,
      name: nameIn(region, locale),
      cities: cities
        .filter((city) => city.region_id === region.id)
        .map((city) => ({ id: city.id, name: nameIn(city, locale) }))
        .sort(byName(locale)),
    }))
    .filter((region) => region.cities.length > 0);
}

export interface CityLink {
  id: string;
  name: string;
  slug: string;
}

export interface HomeRegion {
  id: string;
  name: string;
  /** Featured cities, shown first. */
  featured: CityLink[];
  /** Every other active city of the region. */
  others: CityLink[];
}

/**
 * Every region with all its active cities for the home page: featured cities first, the rest
 * after, each sorted by name. Regions without any active city are dropped. Returns null (and
 * logs) when the database cannot be reached, so the page renders without that section.
 */
export async function getCitiesByRegion(locale: Locale): Promise<HomeRegion[] | null> {
  try {
    const supabase = await createClient();
    const [regions, cities] = await Promise.all([
      supabase.from("regions").select("id, code, name_ar, name_fr, name_en, sort_order"),
      supabase
        .from("cities")
        .select("id, region_id, slug, name_ar, name_fr, name_en, is_featured")
        .eq("is_active", true),
    ]);
    if (regions.error || cities.error) {
      console.error(
        "[home] reference data query failed",
        regions.error?.message ?? cities.error?.message,
      );
      return null;
    }
    const rows = (cities.data ?? []) as (CityRow & { is_featured: boolean })[];
    const collator = new Intl.Collator(INTL_LOCALES[locale]);
    const link = (city: CityRow): CityLink => ({
      id: city.id,
      name: nameIn(city, locale),
      slug: city.slug,
    });
    const sortByName = (a: CityLink, b: CityLink) => collator.compare(a.name, b.name);
    return [...((regions.data ?? []) as RegionRow[])]
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.code.localeCompare(b.code))
      .map((region) => {
        const inRegion = rows.filter((city) => city.region_id === region.id);
        return {
          id: region.id,
          name: nameIn(region, locale),
          featured: inRegion
            .filter((city) => city.is_featured)
            .map(link)
            .sort(sortByName),
          others: inRegion
            .filter((city) => !city.is_featured)
            .map(link)
            .sort(sortByName),
        };
      })
      .filter((region) => region.featured.length + region.others.length > 0);
  } catch (error) {
    console.error("[home] reference data query failed", error);
    return null;
  }
}

export interface SalonFormOptions {
  regions: RegionWithCities[];
  categories: NamedOption[];
}

/** Every active city (grouped by region) and salon category, for the create-salon form. */
export async function getSalonFormOptions(locale: Locale): Promise<SalonFormOptions | null> {
  try {
    const supabase = await createClient();
    const [regions, cities, categories] = await Promise.all([
      supabase.from("regions").select("id, code, name_ar, name_fr, name_en, sort_order"),
      supabase.from("cities").select("id, region_id, slug, name_ar, name_fr, name_en"),
      supabase.from("salon_categories").select("id, slug, name_ar, name_fr, name_en, sort_order"),
    ]);
    const error = regions.error ?? cities.error ?? categories.error;
    if (error) {
      console.error("[dashboard] salon form options query failed", error.message);
      return null;
    }
    const categoryRows = [...((categories.data ?? []) as CategoryRow[])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.slug.localeCompare(b.slug),
    );
    return {
      regions: groupCities(
        (regions.data ?? []) as RegionRow[],
        (cities.data ?? []) as CityRow[],
        locale,
      ),
      categories: categoryRows.map((row) => ({ id: row.id, name: nameIn(row, locale) })),
    };
  } catch (error) {
    console.error("[dashboard] salon form options query failed", error);
    return null;
  }
}

export interface SlugOption {
  slug: string;
  name: string;
}

export interface CityOption extends SlugOption {
  id: string;
}

export interface SearchOptions {
  /** Regions in their documented order, each with its active cities sorted by name. */
  regions: Array<{ id: string; name: string; cities: CityOption[] }>;
  citiesBySlug: Map<string, CityOption>;
  salonCategories: SlugOption[];
  serviceCategories: SlugOption[];
}

function bySortOrder(a: CategoryRow, b: CategoryRow) {
  return (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.slug.localeCompare(b.slug);
}

/**
 * Cities (by region) and salon/service categories with their slugs, for the marketplace search
 * forms and to validate search URLs. Cached per request; null when the database is unreachable.
 */
export const getSearchOptions = cache(async (locale: Locale): Promise<SearchOptions | null> => {
  try {
    const supabase = await createClient();
    const [regions, cities, salonCategories, serviceCategories] = await Promise.all([
      supabase.from("regions").select("id, code, name_ar, name_fr, name_en, sort_order"),
      supabase.from("cities").select("id, region_id, slug, name_ar, name_fr, name_en"),
      supabase.from("salon_categories").select("id, slug, name_ar, name_fr, name_en, sort_order"),
      supabase.from("service_categories").select("id, slug, name_ar, name_fr, name_en, sort_order"),
    ]);
    const error = regions.error ?? cities.error ?? salonCategories.error ?? serviceCategories.error;
    if (error) {
      console.error("[search] reference data query failed", error.message);
      return null;
    }
    const cityRows = (cities.data ?? []) as CityRow[];
    const citiesBySlug = new Map<string, CityOption>(
      cityRows.map((city) => [
        city.slug,
        { id: city.id, slug: city.slug, name: nameIn(city, locale) },
      ]),
    );
    const collator = new Intl.Collator(INTL_LOCALES[locale]);
    const regionRows = [...((regions.data ?? []) as RegionRow[])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.code.localeCompare(b.code),
    );
    return {
      regions: regionRows
        .map((region) => ({
          id: region.id,
          name: nameIn(region, locale),
          cities: cityRows
            .filter((city) => city.region_id === region.id)
            .map((city) => citiesBySlug.get(city.slug)!)
            .sort((a, b) => collator.compare(a.name, b.name)),
        }))
        .filter((region) => region.cities.length > 0),
      citiesBySlug,
      salonCategories: [...((salonCategories.data ?? []) as CategoryRow[])]
        .sort(bySortOrder)
        .map((row) => ({ slug: row.slug, name: nameIn(row, locale) })),
      serviceCategories: [...((serviceCategories.data ?? []) as CategoryRow[])]
        .sort(bySortOrder)
        .map((row) => ({ slug: row.slug, name: nameIn(row, locale) })),
    };
  } catch (error) {
    console.error("[search] reference data query failed", error);
    return null;
  }
});

/** Active neighbourhoods of a city, sorted by name (empty when the city has none). */
export async function getNeighborhoods(cityId: string, locale: Locale): Promise<CityOption[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("neighborhoods")
      .select("id, slug, name_ar, name_fr, name_en")
      .eq("city_id", cityId);
    if (error) {
      console.error("[search] neighborhoods query failed", error.message);
      return [];
    }
    const collator = new Intl.Collator(INTL_LOCALES[locale]);
    return ((data ?? []) as Array<Named & { id: string; slug: string }>)
      .map((row) => ({ id: row.id, slug: row.slug, name: nameIn(row, locale) }))
      .sort((a, b) => collator.compare(a.name, b.name));
  } catch (error) {
    console.error("[search] neighborhoods query failed", error);
    return [];
  }
}
