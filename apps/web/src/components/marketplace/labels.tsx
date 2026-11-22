import { formatMoney } from "@salonix/domain";
import type { Locale } from "@salonix/validation";
import { BadgeCheck, Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatNumber } from "@/lib/format";
import type { PriceType } from "@/lib/marketplace-types";
import { durationParts, formatRating } from "@/lib/marketplace-format";
import { cn } from "@/lib/utils";

/**
 * Small marketplace labels shared by server and client components (non-async, next-intl hooks).
 */

export function useDurationLabel() {
  const t = useTranslations("marketplace.duration");
  const locale = useLocale();
  return (totalMinutes: number) => {
    const { hours, minutes } = durationParts(totalMinutes);
    const h = formatNumber(hours, locale);
    const m = formatNumber(minutes, locale);
    if (hours === 0) return t("minutes", { minutes: m });
    if (minutes === 0) return t("hours", { hours: h });
    return t("hoursMinutes", { hours: h, minutes: m });
  };
}

export function usePriceLabel() {
  const t = useTranslations("marketplace");
  const locale = useLocale();
  return (priceType: PriceType, priceMinor: number | null, currency = "MAD") => {
    if (priceType === "on_request" || priceMinor === null) return t("priceOnRequest");
    const amount = formatMoney(priceMinor, locale, currency);
    return priceType === "starting_at" ? t("priceFrom", { amount }) : amount;
  };
}

/** "★ 4,5 (12 avis)" with a full sentence for screen readers; "New on Salonix" without reviews. */
export function RatingSummary({
  value,
  count,
  className,
  size = "sm",
}: {
  value: number | null;
  count: number;
  className?: string;
  size?: "sm" | "lg";
}) {
  const t = useTranslations("marketplace");
  const locale = useLocale();
  if (value === null || count === 0) {
    return (
      <p className={cn("text-sm font-medium text-muted-foreground", className)}>
        {t("noReviews")}
      </p>
    );
  }
  const rating = formatRating(value, locale);
  const reviews = t("reviewsCount", { count, formatted: formatNumber(count, locale) });
  return (
    <p
      className={cn(
        "flex items-center gap-1.5",
        size === "lg" ? "text-base" : "text-sm",
        className,
      )}
    >
      <Star
        aria-hidden="true"
        className={cn("shrink-0 fill-accent text-accent", size === "lg" ? "size-5" : "size-4")}
      />
      <span className="sr-only">{t("ratingLabel", { rating, reviews })}</span>
      <span aria-hidden="true" className="font-semibold text-foreground">
        {rating}
      </span>
      <span aria-hidden="true" className="text-muted-foreground">
        ({reviews})
      </span>
    </p>
  );
}

export function VerifiedBadge({ className }: { className?: string }) {
  const t = useTranslations("marketplace");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs leading-5 font-semibold text-success",
        className,
      )}
    >
      <BadgeCheck aria-hidden="true" className="size-3.5" />
      {t("verified")}
    </span>
  );
}

/** Five stars for a review's rating (decorative; the number is given in words). */
export function Stars({ rating, locale }: { rating: number; locale: Locale }) {
  const t = useTranslations("marketplace");
  return (
    <span className="inline-flex items-center gap-0.5">
      <span className="sr-only">
        {t("starsLabel", { rating: formatNumber(rating, locale) })}
      </span>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={cn("size-4", n <= rating ? "fill-accent text-accent" : "text-border-strong")}
        />
      ))}
    </span>
  );
}
