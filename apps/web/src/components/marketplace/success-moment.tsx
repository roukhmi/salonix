import { Check, Hourglass } from "lucide-react";
import type { CSSProperties } from "react";
import { Khatam } from "@/components/brand/khatam";
import { cn } from "@/lib/utils";

const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Booking success moment (design system "SuccessMoment"): the khatam settles into place, the
 * check (or hourglass for a pending request) pops in and, when confirmed, eight saffron sparks
 * drift out along the star's points. Symmetric, so nothing mirrors in Arabic; under reduced
 * motion the final frame shows at once (globals.css).
 */
export function SuccessMoment({ variant }: { variant: "confirmed" | "pending" }) {
  const confirmed = variant === "confirmed";
  return (
    <div className="relative mx-auto size-24" aria-hidden="true">
      <Khatam
        className={cn(
          "size-24 [animation:success-star_600ms_var(--ease-emphasis)_both]",
          confirmed ? "text-primary" : "text-info",
        )}
        style={{ "--khatam-center": "var(--surface)" } as CSSProperties}
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <span
          className={cn(
            "inline-flex size-10 animate-pop-in items-center justify-center rounded-full bg-surface [animation-delay:420ms]",
            confirmed ? "text-primary" : "text-info",
          )}
        >
          {confirmed ? (
            <Check className="size-6" strokeWidth={2.5} />
          ) : (
            <Hourglass className="size-5" />
          )}
        </span>
      </span>
      {confirmed
        ? SPARKS.map((angle) => (
            <span
              key={angle}
              className="absolute start-1/2 top-1/2 -ms-1 -mt-1 size-2 [animation:success-spark_600ms_var(--ease-out-soft)_520ms_both] rounded-full bg-accent opacity-0"
              style={{ "--angle": `${angle}deg` } as CSSProperties}
            />
          ))
        : null}
    </div>
  );
}
