import { searchParamsFromFilters, type SearchParamName } from "@salonix/domain";
import { INTL_LOCALES, type Locale } from "@salonix/validation";
import { X } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/marketplace/empty-state";
import { ResultsList } from "@/components/marketplace/results-list";
import { FiltersDisclosure, SearchForm } from "@/components/marketplace/search-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { searchSalonWindows } from "@/lib/marketplace";
import { activeFilterCount, searchWindows } from "@/lib/search";
import { resolveSearch } from "@/lib/search-server";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/salons">): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "search" });
  return { title: t("title") };
}

function listOf(items: string[], locale: Locale): string {
  return new Intl.ListFormat(INTL_LOCALES[locale], { type: "conjunction" }).format(items);
}

/** Marketplace results (MKT-02…MKT-12). Invalid URL parameters never produce an error page. */
export default async function SalonsPage({ params, searchParams }: PageProps<"/[locale]/salons">) {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "search" });
  const tErrors = await getTranslations({ locale, namespace: "apiErrors" });
  const resolved = await resolveSearch(locale, await searchParams);

  if (!resolved) {
    return (
      <>
        <PageHeader title={t("title")} lead={t("lead")} />
        <div className="container-page py-10">
          <Alert tone="error">{t("unavailable")}</Alert>
        </div>
      </>
    );
  }

  const { options, filters, invalid, neighborhoods, args } = resolved;
  const result = await searchSalonWindows(args, searchWindows(filters.page));
  const categoryNames = Object.fromEntries(options.salonCategories.map((c) => [c.slug, c.name]));
  const paramNames = invalid.map((name: SearchParamName) => t(`params.${name}`));
  const filtered = activeFilterCount(filters) > 0;
  const tAudience = await getTranslations({ locale, namespace: "salon.audience" });
  const cityName = filters.city
    ? options.regions.flatMap((region) => region.cities).find((c) => c.slug === filters.city)?.name
    : undefined;
  const nameOf = (list: Array<{ slug: string; name: string }>, slug: string | undefined) =>
    list.find((item) => item.slug === slug)?.name ?? slug;
  // One removable chip per applied filter; removing the city also removes its neighbourhood.
  const chips = (
    [
      ["city", cityName],
      ["neighborhood", nameOf(neighborhoods, filters.neighborhood)],
      ["service", nameOf(options.serviceCategories, filters.service)],
      ["category", nameOf(options.salonCategories, filters.category)],
      ["audience", filters.audience ? tAudience(filters.audience) : undefined],
      ["q", filters.q ? t("chipQuery", { q: filters.q }) : undefined],
    ] as const
  ).flatMap(([name, label]) => {
    if (!filters[name] || !label) return [];
    const rest = { ...filters, page: 1, [name]: undefined };
    if (name === "city") rest.neighborhood = undefined;
    return [{ name, label, query: Object.fromEntries(searchParamsFromFilters(rest)) }];
  });
  const formOptions = {
    regions: options.regions.map((region) => ({
      id: region.id,
      name: region.name,
      cities: region.cities.map(({ slug, name }) => ({ slug, name })),
    })),
    salonCategories: options.salonCategories,
    serviceCategories: options.serviceCategories,
    neighborhoods: neighborhoods.map(({ slug, name }) => ({ slug, name })),
  };
  const values = {
    city: filters.city,
    neighborhood: filters.neighborhood,
    category: filters.category,
    service: filters.service,
    audience: filters.audience,
    q: filters.q,
  };

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <div className="container-page grid gap-8 py-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10 lg:py-12">
        <aside aria-labelledby="filters-title" className="lg:sticky lg:top-24 lg:self-start">
          <h2
            id="filters-title"
            className="sr-only lg:not-sr-only lg:mb-4 lg:text-xl lg:font-semibold"
          >
            {t("filters")}
          </h2>
          <FiltersDisclosure activeCount={activeFilterCount(filters)}>
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-soft">
              <SearchForm
                key={JSON.stringify(values)}
                variant="results"
                options={formOptions}
                values={values}
              />
              {filtered ? (
                <Link
                  href="/salons"
                  className={buttonVariants({ variant: "ghost", className: "mt-2 w-full" })}
                  data-testid="clear-filters"
                >
                  {t("clearFilters")}
                </Link>
              ) : null}
            </div>
          </FiltersDisclosure>
        </aside>

        <section aria-labelledby="results-title" className="min-w-0 space-y-5">
          <h2 id="results-title" className="text-display-lg font-semibold">
            {cityName ? t("resultsTitleCity", { city: cityName }) : t("resultsTitle")}
          </h2>
          {chips.length > 0 ? (
            <ul
              aria-label={t("activeFilters")}
              className="flex flex-wrap gap-2"
              data-testid="active-filters"
            >
              {chips.map((chip) => (
                <li key={chip.name} className="animate-pop-in">
                  <Link
                    href={{ pathname: "/salons", query: chip.query }}
                    aria-label={t("removeFilter", { filter: chip.label })}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft ps-4 pe-3 text-sm font-semibold text-primary-soft-foreground transition-colors hover:border-primary"
                  >
                    {chip.label}
                    <X aria-hidden="true" className="size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {invalid.length > 0 ? (
            <Alert data-testid="invalid-filters">
              {t("invalidNotice", { params: listOf(paramNames, locale) })}
            </Alert>
          ) : null}
          {!result.ok ? (
            <Alert tone="error" data-testid="search-error">
              {tErrors(result.code)}
            </Alert>
          ) : result.data.rows.length === 0 ? (
            <EmptyState
              testId="results-empty"
              headingLevel="h3"
              title={t("emptyTitle")}
              text={filtered ? t("emptyText") : t("emptyTextNoFilters")}
              action={
                filtered ? (
                  <Link href="/salons" className={buttonVariants({ variant: "secondary" })}>
                    {t("clearFilters")}
                  </Link>
                ) : null
              }
            />
          ) : (
            <ResultsList
              // A new search starts a new list (load more state is per search).
              key={JSON.stringify(values)}
              initialRows={result.data.rows}
              total={result.data.total}
              page={filters.page}
              filters={filters}
              categoryNames={categoryNames}
            />
          )}
        </section>
      </div>
    </>
  );
}
