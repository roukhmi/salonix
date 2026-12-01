"use client";

import { CalendarCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * Phone salon page (design system "StickyBookBar"): starting price, confirmation mode and Book.
 * Appears once the page's main Book button has scrolled out of view; sits above the hosting
 * badge zone; hidden from 1024px, where the booking card is sticky instead.
 */
export function StickyBookBar({
  href,
  bookLabel,
  priceLabel,
  modeLabel,
}: {
  href: string;
  bookLabel: string;
  priceLabel: string | null;
  modeLabel: string;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.querySelector('[data-testid="book-cta"]');
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(!entry?.isIntersecting), {
      threshold: 0,
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  if (!visible) return null;
  return (
    <div
      className="fixed inset-x-3 bottom-[calc(var(--badge-clear-y)+env(safe-area-inset-bottom,0px))] z-20 animate-rise lg:hidden"
      data-testid="sticky-book-bar"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-raised p-3 shadow-lg">
        <div className="min-w-0 flex-1">
          {priceLabel ? <p className="font-semibold tabular-nums">{priceLabel}</p> : null}
          <p className="truncate text-sm text-muted-foreground">{modeLabel}</p>
        </div>
        <Link href={href} className={cn(buttonVariants(), "shrink-0")}>
          <CalendarCheck aria-hidden="true" />
          {bookLabel}
        </Link>
      </div>
    </div>
  );
}
