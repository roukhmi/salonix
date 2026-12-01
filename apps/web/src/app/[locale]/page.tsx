import type { Locale } from "@salonix/validation";
import { ArrowRight, CalendarCheck, Check, Languages, MapPin } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ArchOutlines, HeroArt } from "@/components/brand/arch-art";
import { Khatam } from "@/components/brand/khatam";
import { buttonVariants } from "@/components/ui/button";
import { pageLocale } from "@/i18n/page-locale";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { stagger } from "@/lib/motion";
import { getCitiesByRegion, type CityLink, type HomeRegion } from "@/lib/reference-data";
import { cn } from "@/lib/utils";

const CUSTOMER_SIGN_UP = { pathname: "/sign-up", query: { type: "customer" } } as const;
const BUSINESS_SIGN_UP = { pathname: "/sign-up", query: { type: "business" } } as const;

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: "home" });
  const regions = await getCitiesByRegion(locale);

  const customerPoints = [
    { key: "find", Icon: MapPin },
    { key: "book", Icon: CalendarCheck },
    { key: "language", Icon: Languages },
  ] as const;

  return (
    <>
      <section aria-labelledby="hero-title" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 pattern-zellige [mask-image:linear-gradient(to_bottom,black_20%,transparent_90%)]"
        />
        <div className="relative container-page grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:py-24">
          <div className="motion-safe:animate-rise">
            <p className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 eyebrow text-primary-soft-foreground">
              <Khatam className="size-3.5 text-primary" />
              {t("hero.eyebrow")}
            </p>
            <h1 id="hero-title" className="mt-5 text-display-2xl font-semibold text-foreground">
              {t("hero.title")}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
              {t("hero.lead")}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link href={CUSTOMER_SIGN_UP} className={buttonVariants({ size: "lg" })}>
                {t("hero.ctaCustomer")}
                <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" data-icon="arrow" />
              </Link>
              <Link
                href={BUSINESS_SIGN_UP}
                className={buttonVariants({ variant: "secondary", size: "lg" })}
              >
                {t("hero.ctaBusiness")}
              </Link>
            </div>
            <p className="mt-5 max-w-xl text-sm text-muted-foreground">{t("hero.note")}</p>
          </div>
          <HeroArt className="mx-auto max-w-[19rem] sm:max-w-sm lg:max-w-md" />
        </div>
      </section>

      <section aria-labelledby="customers-title" className="border-t border-border py-16 lg:py-24">
        <div className="container-page">
          <div className="max-w-2xl">
            <p className="eyebrow text-primary">{t("customers.eyebrow")}</p>
            <h2 id="customers-title" className="mt-3 text-display-xl font-semibold">
              {t("customers.title")}
            </h2>
          </div>
          <ul className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
            {customerPoints.map(({ key, Icon }) => (
              <li
                key={key}
                className="rounded-2xl border border-border bg-surface p-6 shadow-soft transition-shadow hover:shadow-lifted"
              >
                <span className="inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <h3 className="mt-5 text-xl font-semibold">{t(`customers.points.${key}.title`)}</h3>
                <p className="mt-2 text-muted-foreground">{t(`customers.points.${key}.text`)}</p>
              </li>
            ))}
          </ul>
          <Link
            href={CUSTOMER_SIGN_UP}
            className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "mt-10")}
          >
            {t("customers.cta")}
            <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
        </div>
      </section>

      <section
        aria-labelledby="business-title"
        className="inverse relative overflow-hidden bg-inverse text-inverse-foreground"
      >
        <div aria-hidden="true" className="absolute inset-0 pattern-zellige-inverse opacity-70" />
        <div className="relative container-page grid items-center gap-12 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
          <div>
            <p className="eyebrow text-inverse-accent">{t("business.eyebrow")}</p>
            <h2 id="business-title" className="mt-3 text-display-xl font-semibold">
              {t("business.title")}
            </h2>
            <p className="mt-5 max-w-xl text-lg text-inverse-muted">{t("business.lead")}</p>
            <ul className="mt-8 space-y-3">
              {(["page", "agenda", "free"] as const).map((key) => (
                <li key={key} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-inverse-accent text-inverse">
                    <Check aria-hidden="true" className="size-4" />
                  </span>
                  <span>{t(`business.points.${key}`)}</span>
                </li>
              ))}
            </ul>
            <Link
              href={BUSINESS_SIGN_UP}
              className={cn(buttonVariants({ variant: "inverse", size: "lg" }), "mt-10")}
            >
              {t("business.cta")}
              <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
            </Link>
          </div>
          <ArchOutlines className="mx-auto max-w-xs lg:max-w-sm" />
        </div>
      </section>

      {regions && regions.length > 0 ? <AcrossMorocco locale={locale} regions={regions} /> : null}

      <section aria-labelledby="final-title" className="py-16 lg:py-24">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-3xl bg-primary-soft px-6 py-12 text-center sm:px-12">
            <div aria-hidden="true" className="absolute inset-0 pattern-zellige opacity-80" />
            <div className="relative">
              <h2 id="final-title" className="text-display-xl font-semibold">
                {t("finalCta.title")}
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">
                {t("finalCta.text")}
              </p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <Link href={CUSTOMER_SIGN_UP} className={buttonVariants({ size: "lg" })}>
                  {t("finalCta.customer")}
                </Link>
                <Link
                  href={BUSINESS_SIGN_UP}
                  className={buttonVariants({ variant: "secondary", size: "lg" })}
                >
                  {t("finalCta.business")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

const CITY_CHIP =
  "inline-flex min-h-11 items-center rounded-full border border-border bg-background px-4 py-1 text-sm transition-colors hover:border-primary/50 hover:bg-primary-soft hover:text-primary";

function CityChips({
  cities,
  label,
  testId,
}: {
  cities: CityLink[];
  label: string;
  testId: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {cities.map((city) => (
        <li key={city.id} data-testid={testId}>
          <Link href={{ pathname: "/salons", query: { city: city.slug } }} className={CITY_CHIP}>
            {city.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Every region with all its cities (featured first, the others behind a disclosure), each city
 * opening the salon search filtered on it. Data from Supabase, in the active language.
 */
async function AcrossMorocco({ locale, regions }: { locale: Locale; regions: HomeRegion[] }) {
  const t = await getTranslations({ locale, namespace: "home.morocco" });
  return (
    <section
      aria-labelledby="morocco-title"
      data-testid="across-morocco"
      className="border-t border-border bg-surface-muted py-16 lg:py-24"
    >
      <div className="container-page">
        <div className="max-w-2xl">
          <p className="eyebrow text-primary">{t("eyebrow")}</p>
          <h2 id="morocco-title" className="mt-3 text-display-xl font-semibold">
            {t("title")}
          </h2>
          <p className="mt-4 text-lg text-muted-foreground">{t("lead")}</p>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {regions.map((region, index) => (
            <li
              key={region.id}
              data-testid="region"
              className="animate-rise rounded-2xl border border-border bg-surface p-5 shadow-soft transition-shadow duration-300 hover:shadow-lifted"
              style={stagger(index)}
            >
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <Khatam className="size-4 shrink-0 text-accent" />
                {region.name}
              </h3>
              <div className="mt-3 space-y-3">
                {region.featured.length > 0 ? (
                  <CityChips
                    cities={region.featured}
                    label={t("citiesLabel", { region: region.name })}
                    testId="featured-city"
                  />
                ) : null}
                {region.others.length > 0 && region.featured.length === 0 ? (
                  <CityChips
                    cities={region.others}
                    label={t("allCitiesLabel", { region: region.name })}
                    testId="city"
                  />
                ) : null}
                {region.others.length > 0 && region.featured.length > 0 ? (
                  <details className="group">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                      {t("moreCities", { count: formatNumber(region.others.length, locale) })}
                    </summary>
                    <div className="mt-2 animate-fade-in">
                      <CityChips
                        cities={region.others}
                        label={t("allCitiesLabel", { region: region.name })}
                        testId="city"
                      />
                    </div>
                  </details>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
