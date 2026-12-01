import { isApiErrorCode } from "@salonix/api";
import { formatMoney, utcToZoned } from "@salonix/domain";
import type { Locale } from "@salonix/validation";
import {
  CalendarCheck,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { FavoriteButton } from "@/components/marketplace/favorite-button";
import { SalonGallery } from "@/components/marketplace/salon-gallery";
import { StickyBookBar } from "@/components/marketplace/sticky-book-bar";
import { ReportForm } from "@/components/marketplace/report-form";
import { RatingSummary, Stars, VerifiedBadge } from "@/components/marketplace/labels";
import { SalonCover, SalonLogo, StaffAvatar } from "@/components/marketplace/salon-media";
import { ServiceList } from "@/components/marketplace/service-list";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { pageLocale } from "@/i18n/page-locale";
import { formatDate, formatNumber } from "@/lib/format";
import { getSalonPage, isFavoriteSalon } from "@/lib/marketplace";
import { isSalonSlug, loadSalonPage } from "@/lib/salon-page";
import { hoursByWeekday, weekdayName } from "@/lib/marketplace-format";
import { nameIn, ratingValue, type SalonPage } from "@/lib/marketplace-types";
import { salonMediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";
import { getViewer } from "@/lib/viewer";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/s/[slug]">): Promise<Metadata> {
  await pageLocale(params);
  const { slug } = await params;
  if (!isSalonSlug(slug)) return {};
  const result = await getSalonPage(slug);
  if (!result.ok) return {};
  const { salon } = result.data;
  return {
    title: salon.name,
    description: salon.description?.slice(0, 160) ?? undefined,
    robots: salon.status === "published" ? undefined : { index: false },
  };
}

/** Salon page (MKT-05…MKT-09): everything a customer needs before booking. */
export default async function SalonPageRoute({
  params,
  searchParams,
}: PageProps<"/[locale]/s/[slug]">) {
  const locale = await pageLocale(params);
  const { report } = await searchParams;
  const { slug } = await params;
  const page = await loadSalonPage(slug);
  const { salon } = page;
  const services = page.services ?? [];
  const staff = page.staff ?? [];
  const gallery = page.gallery ?? [];
  const reviews = page.reviews ?? [];
  const viewer = await getViewer();
  const favorite = viewer ? await isFavoriteSalon(salon.id) : false;
  const t = await getTranslations({ locale, namespace: "salonPage" });
  const tReport = await getTranslations({ locale, namespace: "report" });
  const tErrors = await getTranslations({ locale, namespace: "apiErrors" });
  const returnTo = `/${locale}/s/${salon.slug}`;
  const tAudience = await getTranslations({ locale, namespace: "salon.audience" });
  const tMarket = await getTranslations({ locale, namespace: "marketplace" });
  const published = salon.status === "published";
  const bookable = published && services.length > 0;
  const canReport = viewer !== null && published;
  // Lowest listed price (fixed or "from") for the phone Book bar.
  const listedPrices = services
    .filter((service) => service.price_type !== "on_request" && service.price_minor !== null)
    .map((service) => service.price_minor as number);
  const fromPrice = listedPrices.length > 0 ? Math.min(...listedPrices) : null;
  const galleryPhotos = gallery.flatMap((image, index) => {
    const src = salonMediaUrl(image.path);
    return src
      ? [
          {
            src,
            alt: t("galleryAlt", { index: formatNumber(index + 1, locale), name: salon.name }),
          },
        ]
      : [];
  });
  const location = [
    salon.neighborhood ? nameIn(salon.neighborhood, locale) : null,
    salon.city ? nameIn(salon.city, locale) : null,
  ].filter((part): part is string => Boolean(part));
  const allAutomatic =
    salon.booking_mode === "automatic" &&
    services.every((service) => service.booking_mode === "automatic");
  const rating = ratingValue(salon.rating_avg);

  return (
    <article aria-labelledby="salon-name" data-testid="salon-page">
      <SalonCover
        path={salon.cover_path}
        priority
        sizes="100vw"
        className="h-44 border-b border-border sm:h-60 lg:h-72"
      />
      <div className="container-page">
        <header className="relative -mt-12 flex flex-col gap-5 pb-8 sm:-mt-14 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end">
            <SalonLogo path={salon.logo_path} name={salon.name} size="lg" />
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {salon.is_verified ? <VerifiedBadge /> : null}
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs leading-5 font-semibold text-muted-foreground">
                  <Users aria-hidden="true" className="size-3.5" />
                  {tAudience(salon.audience)}
                </span>
              </div>
              <h1 id="salon-name" className="text-display-xl font-semibold break-words">
                {salon.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <RatingSummary value={rating} count={salon.rating_count} size="lg" />
                {location.length > 0 ? (
                  <p className="flex items-center gap-1.5 text-muted-foreground">
                    <MapPin aria-hidden="true" className="size-4 shrink-0" />
                    {location.join(tMarket("locationSeparator"))}
                  </p>
                ) : null}
              </div>
              {salon.categories && salon.categories.length > 0 ? (
                <ul aria-label={tMarket("categoriesLabel")} className="flex flex-wrap gap-1.5">
                  {salon.categories.map((category) => (
                    <li
                      key={category.slug}
                      className="rounded-full border border-border bg-surface px-3 py-0.5 text-sm"
                    >
                      {nameIn(category, locale)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            {bookable ? (
              <Link
                href={`/s/${salon.slug}/book`}
                className={buttonVariants({ size: "lg" })}
                data-testid="book-cta"
              >
                <CalendarCheck aria-hidden="true" />
                {t("book")}
              </Link>
            ) : null}
            {published ? (
              <FavoriteButton
                salonId={salon.id}
                salonName={salon.name}
                initialFavorite={favorite}
                signedIn={viewer !== null}
                returnPath={`/s/${salon.slug}`}
              />
            ) : null}
          </div>
        </header>

        {typeof report === "string" ? (
          <Alert
            tone={report === "ok" ? "success" : "error"}
            className="mb-8"
            data-testid="report-result"
          >
            {report === "ok"
              ? tReport("sent")
              : isApiErrorCode(report)
                ? tErrors(report)
                : tErrors("UNKNOWN")}
          </Alert>
        ) : null}
        {!published ? (
          <Alert className="mb-8" data-testid="salon-preview">
            {t("preview")}
          </Alert>
        ) : null}

        <div className="grid gap-10 pb-16 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-12">
          <div className="min-w-0 space-y-12">
            {salon.description ? (
              <section aria-labelledby="about-title">
                <h2 id="about-title" className="text-display-lg font-semibold">
                  {t("about")}
                </h2>
                <p className="mt-4 max-w-prose text-lg leading-relaxed whitespace-pre-line text-muted-foreground">
                  {salon.description}
                </p>
              </section>
            ) : null}

            <section
              aria-labelledby="services-title"
              data-testid="salon-services"
              className="animate-rise"
            >
              <h2 id="services-title" className="text-display-lg font-semibold">
                {t("services")}
              </h2>
              {services.length > 0 ? (
                <ServiceList services={services} salonSlug={salon.slug} bookable={bookable} />
              ) : (
                <p className="mt-4 text-muted-foreground">{t("noServices")}</p>
              )}
            </section>

            {staff.length > 0 ? (
              <section
                aria-labelledby="team-title"
                data-testid="salon-staff"
                className="animate-rise"
              >
                <h2 id="team-title" className="text-display-lg font-semibold">
                  {t("team")}
                </h2>
                <ul className="mt-5 grid gap-4 sm:grid-cols-2">
                  {staff.map((member) => (
                    <li
                      key={member.id}
                      data-testid="staff-member"
                      className="flex items-start gap-4 rounded-2xl border border-border bg-surface p-4"
                    >
                      <StaffAvatar path={member.avatar_path} name={member.display_name} />
                      <div className="min-w-0">
                        <h3 className="text-lg font-semibold break-words">{member.display_name}</h3>
                        {member.bio ? (
                          <p className="mt-1 text-sm text-muted-foreground">{member.bio}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {galleryPhotos.length > 0 ? (
              <section aria-labelledby="gallery-title" className="animate-rise">
                <h2 id="gallery-title" className="text-display-lg font-semibold">
                  {t("gallery")}
                </h2>
                <SalonGallery photos={galleryPhotos} salonName={salon.name} />
              </section>
            ) : null}

            <section
              aria-labelledby="reviews-title"
              data-testid="salon-reviews"
              className="animate-rise"
            >
              <h2 id="reviews-title" className="text-display-lg font-semibold">
                {t("reviews")}
              </h2>
              <RatingSummary value={rating} count={salon.rating_count} size="lg" className="mt-3" />
              {reviews.length > 0 ? (
                <ul className="mt-5 space-y-4">
                  {reviews.map((review) => (
                    <li
                      key={review.id}
                      className="rounded-2xl border border-border bg-surface p-5"
                      data-testid="review"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">
                          {review.reviewer_name ?? t("anonymousReviewer")}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(review.created_at, locale)}
                        </p>
                      </div>
                      <div className="mt-1">
                        <Stars rating={review.rating} locale={locale} />
                      </div>
                      {review.comment ? (
                        <p className="mt-3 whitespace-pre-line">{review.comment}</p>
                      ) : null}
                      {canReport ? (
                        <ReportForm
                          locale={locale}
                          targetType="review"
                          targetId={review.id}
                          returnTo={returnTo}
                          className="mt-3"
                        />
                      ) : null}
                      {review.salon_reply ? (
                        <div className="mt-4 rounded-xl border-s-4 border-primary/40 bg-surface-muted p-4">
                          <p className="text-sm font-semibold">{t("salonReply")}</p>
                          <p className="mt-1 text-sm whitespace-pre-line">{review.salon_reply}</p>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-muted-foreground">{t("noReviews")}</p>
              )}
            </section>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
            {bookable ? (
              <div className="rounded-2xl border border-border bg-surface p-5 shadow-soft">
                <p className="flex items-start gap-2 font-semibold">
                  <ShieldCheck aria-hidden="true" className="mt-1 size-5 shrink-0 text-primary" />
                  {allAutomatic ? t("instantConfirmation") : t("requestConfirmation")}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {salon.cancellation_cutoff_minutes > 0
                    ? t("cancellationPolicy", {
                        minutes: formatNumber(
                          Math.max(1, Math.round(salon.cancellation_cutoff_minutes / 60)),
                          locale,
                        ),
                      })
                    : t("cancellationAnytime")}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">{t("payAtSalon")}</p>
                <Link
                  href={`/s/${salon.slug}/book`}
                  className={cn(buttonVariants({ size: "lg" }), "mt-4 w-full")}
                >
                  <CalendarCheck aria-hidden="true" />
                  {t("book")}
                </Link>
              </div>
            ) : null}
            <OpeningHours page={page} locale={locale} />
            <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
              <h2 className="text-xl font-semibold">{t("contact")}</h2>
              {salon.address_line || location.length > 0 ? (
                <p className="flex items-start gap-2">
                  <MapPin aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
                  <span>
                    {[salon.address_line, ...location]
                      .filter(Boolean)
                      .join(tMarket("locationSeparator"))}
                  </span>
                </p>
              ) : null}
              {salon.phone ? (
                <a
                  href={`tel:${salon.phone}`}
                  className="flex min-h-11 items-center gap-2 rounded-md font-semibold text-primary underline-offset-4 hover:underline"
                >
                  <Phone aria-hidden="true" className="size-4 shrink-0" />
                  <span className="sr-only">{t("phone")}</span>
                  <span dir="ltr">{salon.phone}</span>
                </a>
              ) : null}
              {salon.whatsapp ? (
                <a
                  href={`https://wa.me/${salon.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center gap-2 rounded-md font-semibold text-primary underline-offset-4 hover:underline"
                >
                  <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
                  {t("whatsapp")}
                </a>
              ) : null}
            </div>
            {canReport ? (
              <ReportForm
                locale={locale}
                targetType="salon"
                targetId={salon.id}
                returnTo={returnTo}
              />
            ) : null}
          </aside>
        </div>
      </div>
      {bookable ? (
        <StickyBookBar
          href={`/s/${salon.slug}/book`}
          bookLabel={t("book")}
          priceLabel={
            fromPrice !== null
              ? tMarket("priceFrom", { amount: formatMoney(fromPrice, locale) })
              : null
          }
          modeLabel={allAutomatic ? t("instantConfirmation") : t("requestConfirmation")}
        />
      ) : null}
    </article>
  );
}

async function OpeningHours({ page, locale }: { page: SalonPage; locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "salonPage" });
  const days = hoursByWeekday(page.hours ?? []);
  const today = utcToZoned(new Date(), page.salon.timezone).isoWeekday;
  return (
    <div className="rounded-2xl border border-border bg-surface p-5" data-testid="opening-hours">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Clock aria-hidden="true" className="size-5 text-primary" />
        {t("hours")}
      </h2>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">{t("hours")}</caption>
        <tbody>
          {days.map((intervals, index) => {
            const weekday = index + 1;
            const isToday = weekday === today;
            return (
              <tr
                key={weekday}
                className={cn("border-b border-border last:border-0", isToday && "font-semibold")}
                aria-current={isToday ? "date" : undefined}
              >
                <th scope="row" className="py-2 pe-3 text-start font-medium">
                  {weekdayName(weekday, locale)}
                  {isToday ? <span className="sr-only"> ({t("today")})</span> : null}
                </th>
                <td className="py-2 text-end">
                  {intervals.length === 0 ? (
                    <span className="text-muted-foreground">{t("closed")}</span>
                  ) : (
                    <span dir="ltr">
                      {intervals
                        .map((interval) => `${interval.opensAt}–${interval.closesAt}`)
                        .join(", ")}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
