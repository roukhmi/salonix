import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("relative overflow-hidden rounded-lg bg-skeleton", className)}
      {...props}
    >
      {/* Shine travelling in the reading direction (off under reduced motion). */}
      <span className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-[var(--skeleton-shine)] to-transparent motion-reduce:hidden" />
    </div>
  );
}
