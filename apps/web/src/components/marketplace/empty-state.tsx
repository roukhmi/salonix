import type { ReactNode } from "react";
import { Khatam } from "@/components/brand/khatam";
import { cn } from "@/lib/utils";

/** An empty list (no results, no bookings, no favourites) with a way forward. */
export function EmptyState({
  title,
  text,
  action,
  headingLevel = "h2",
  className,
  testId,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
  headingLevel?: "h2" | "h3";
  className?: string;
  testId?: string;
}) {
  const Heading = headingLevel;
  return (
    <div
      data-testid={testId}
      className={cn(
        "relative flex animate-pop-in flex-col items-center gap-4 overflow-hidden rounded-3xl border border-dashed border-border-strong bg-surface px-6 py-12 text-center",
        className,
      )}
    >
      <div aria-hidden="true" className="absolute inset-0 pattern-zellige opacity-60" />
      <Khatam className="relative size-12 text-primary-soft" />
      <Heading className="relative text-2xl font-semibold">{title}</Heading>
      {text ? <p className="relative max-w-md text-muted-foreground">{text}</p> : null}
      {action ? <div className="relative">{action}</div> : null}
    </div>
  );
}
