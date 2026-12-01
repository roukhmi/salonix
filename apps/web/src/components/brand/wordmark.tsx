import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * Salonix lockup: an italic "S" set inside a thin Moroccan horseshoe arch (saffron line, rose
 * letter), "SALONIX" in spaced Cormorant capitals and a small tagline. The name stays in Latin
 * script; the tagline follows the page language.
 */
export function Wordmark({
  className,
  inverse = false,
  tagline = true,
}: {
  className?: string;
  inverse?: boolean;
  tagline?: boolean;
}) {
  const t = useTranslations("common");
  const locale = useLocale();
  return (
    <span className={cn("inline-flex items-center gap-2 sm:gap-2.5", className)}>
      <span
        aria-hidden="true"
        className="relative inline-flex h-9 w-7 shrink-0 items-center justify-center sm:h-10 sm:w-8"
      >
        <svg viewBox="0 0 32 40" fill="none" className="absolute inset-0 size-full">
          <path
            d="M6.5 39V21.5C3.2 16.4 4.6 3.5 16 3.5s12.8 12.9 9.5 18V39"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            className={inverse ? "text-inverse-accent" : "text-accent"}
          />
          <path
            d="M3 39h26"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            className={inverse ? "text-inverse-accent" : "text-accent"}
          />
        </svg>
        {/* The letter is CSS-generated: decorative, so it is not part of the link's visible text
            (the link is named "Salonix — …"; WCAG 2.5.3 label in name). */}
        <span
          className={cn(
            "relative translate-y-1 font-[family-name:var(--font-cormorant)] text-[1.25rem] leading-none font-medium italic before:content-['S'] sm:text-[1.45rem]",
            inverse ? "text-inverse-foreground" : "text-primary",
          )}
        />
      </span>
      <span className="flex flex-col leading-none">
        <span
          lang="en"
          dir="ltr"
          className={cn(
            "font-[family-name:var(--font-cormorant)] text-[1.15rem] font-medium tracking-[0.14em] uppercase sm:text-[1.35rem] sm:tracking-[0.22em]",
            inverse ? "text-inverse-foreground" : "text-foreground",
          )}
        >
          {t("brand")}
        </span>
        {tagline ? (
          <span
            className={cn(
              "mt-1 text-[0.625rem] font-semibold",
              locale === "ar" ? "" : "tracking-[0.2em] uppercase",
              inverse ? "text-inverse-muted" : "text-muted-foreground",
            )}
          >
            {t("brandTagline")}
          </span>
        ) : null}
      </span>
    </span>
  );
}
