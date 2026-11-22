import Image from "next/image";
import { Khatam } from "@/components/brand/khatam";
import { initialOf } from "@/lib/marketplace-format";
import { salonMediaUrl } from "@/lib/media";
import { cn } from "@/lib/utils";

/**
 * Salon images from public Storage, with brand artwork when a salon has none yet. Storage URLs
 * differ per environment, so images are served as-is (`unoptimized`) rather than through the
 * Next.js image optimizer. Covers and logos are decorative: the salon name is always shown next
 * to them.
 */
export function SalonCover({
  path,
  className,
  priority = false,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
}: {
  path: string | null;
  className?: string;
  priority?: boolean;
  sizes?: string;
}) {
  const url = salonMediaUrl(path);
  return (
    <div className={cn("relative overflow-hidden bg-primary-soft", className)}>
      {url ? (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          priority={priority}
          sizes={sizes}
          className="object-cover"
        />
      ) : (
        <CoverArt />
      )}
    </div>
  );
}

/** Rose arch on zellige: the fallback cover. */
function CoverArt() {
  return (
    <div aria-hidden="true" className="absolute inset-0">
      <div className="absolute inset-0 pattern-zellige" />
      <svg
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMax meet"
        focusable="false"
        className="absolute inset-x-0 bottom-0 h-[88%] w-full"
      >
        <path
          d="M118 180V88a42 42 0 1 1 84 0v92Z"
          fill="var(--rose-200)"
          fillOpacity="0.55"
          stroke="var(--rose-500)"
          strokeOpacity="0.35"
          strokeWidth="1.5"
        />
        <path d="M136 180v-84a24 24 0 1 1 48 0v84Z" fill="var(--rose-500)" fillOpacity="0.18" />
        <circle cx="262" cy="42" r="16" fill="var(--saffron-300)" fillOpacity="0.8" />
      </svg>
    </div>
  );
}

const LOGO_SIZES = {
  sm: "size-12 rounded-xl text-lg",
  md: "size-16 rounded-2xl text-2xl",
  lg: "size-24 rounded-3xl text-4xl sm:size-28",
} as const;

export function SalonLogo({
  path,
  name,
  size = "md",
  className,
}: {
  path: string | null;
  name: string;
  size?: keyof typeof LOGO_SIZES;
  className?: string;
}) {
  const url = salonMediaUrl(path);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden border-2 border-surface bg-primary font-display font-semibold text-primary-foreground shadow-soft",
        LOGO_SIZES[size],
        className,
      )}
    >
      {url ? (
        <Image src={url} alt="" fill unoptimized sizes="112px" className="object-cover" />
      ) : (
        <>
          <Khatam className="absolute size-[140%] text-white/10" />
          <span className="relative">{initialOf(name)}</span>
        </>
      )}
    </span>
  );
}

/** A team member's photo or initial. */
export function StaffAvatar({
  path,
  name,
  size = "md",
}: {
  path: string | null;
  name: string;
  size?: "sm" | "md";
}) {
  const url = salonMediaUrl(path);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-display font-semibold text-accent-soft-foreground",
        size === "sm" ? "size-8 text-sm" : "size-14 text-xl",
      )}
    >
      {url ? (
        <Image src={url} alt="" fill unoptimized sizes="56px" className="object-cover" />
      ) : (
        initialOf(name)
      )}
    </span>
  );
}
