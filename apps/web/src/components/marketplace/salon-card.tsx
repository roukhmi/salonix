import { formatMoney } from "@salonix/domain";
import { MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode, Ref } from "react";
import { Link } from "@/i18n/navigation";
import { locationOf, ratingValue, type SalonSummary } from "@/lib/marketplace-types";
import { RatingSummary, VerifiedBadge } from "./labels";
import { SalonCover, SalonLogo } from "./salon-media";

/**
 * A salon in a result list. The salon name is the card's link; the whole card is clickable
 * through a stretched pseudo-element, and `action` (e.g. a favourite button) sits above it.
 */
export function SalonCard({
  salon,
  categoryNames,
  action,
  linkRef,
  headingLevel = "h2",
}: {
  salon: SalonSummary;
  categoryNames: Readonly<Record<string, string>>;
  action?: ReactNode;
  linkRef?: Ref<HTMLAnchorElement>;
  headingLevel?: "h2" | "h3";
}) {
  const t = useTranslations("marketplace");
  const tAudience = useTranslations("salon.audience");
  const locale = useLocale();
  const Heading = headingLevel;
  const categories = (salon.category_slugs ?? [])
    .map((slug) => categoryNames[slug])
    .filter((name): name is string => Boolean(name))
    .slice(0, 3);

  return (
    <article
      data-testid="salon-card"
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-soft transition-[box-shadow,translate] duration-300 focus-within:shadow-lifted hover:-translate-y-1 hover:shadow-lifted motion-reduce:hover:translate-y-0"
    >
      <SalonCover path={salon.cover_path} className="aspect-[16/9]" />
      <div className="flex flex-1 flex-col gap-3 p-5 pt-0">
        <div className="-mt-7 flex items-end justify-between gap-3">
          <SalonLogo path={salon.logo_path} name={salon.name} size="sm" />
          {salon.is_verified ? <VerifiedBadge className="mb-1" /> : null}
        </div>
        <Heading className="text-xl font-semibold break-words">
          <Link
            ref={linkRef}
            href={`/s/${salon.slug}`}
            className="inline-flex min-h-11 min-w-11 items-center rounded-md after:absolute after:inset-0 after:content-[''] focus-visible:outline-offset-4"
          >
            {salon.name}
          </Link>
        </Heading>
        <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{locationOf(salon, locale).join(t("locationSeparator"))}</span>
        </p>
        <RatingSummary value={ratingValue(salon.rating_avg)} count={salon.rating_count} />
        {categories.length > 0 ? (
          <ul aria-label={t("categoriesLabel")} className="flex flex-wrap gap-1.5">
            {categories.map((name) => (
              <li
                key={name}
                className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs leading-5 font-medium text-muted-foreground"
              >
                {name}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <div className="text-sm">
            <p className="text-muted-foreground">{tAudience(salon.audience)}</p>
            {salon.min_price_minor !== null ? (
              <p className="font-semibold text-foreground" data-testid="salon-min-price">
                {t("priceFrom", { amount: formatMoney(salon.min_price_minor, locale) })}
              </p>
            ) : null}
          </div>
          {action ? <div className="relative z-10">{action}</div> : null}
        </div>
      </div>
    </article>
  );
}
