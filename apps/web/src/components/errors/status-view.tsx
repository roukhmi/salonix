import type { ReactNode } from "react";
import { Khatam } from "@/components/brand/khatam";
import { cn } from "@/lib/utils";

/** Centered message used by the 404 and error pages. */
export function StatusView({
  code,
  title,
  description,
  action,
  className,
}: {
  code?: string;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "container-page flex min-h-[60vh] flex-col items-center justify-center gap-5 py-20 text-center",
        className,
      )}
    >
      <div className="relative flex items-center justify-center" aria-hidden="true">
        <Khatam className="size-20 text-primary-soft" />
        {code ? (
          <span className="absolute font-[family-name:var(--font-cormorant)] text-xl font-semibold text-primary">
            {code}
          </span>
        ) : null}
      </div>
      <h1 className="text-display-xl font-semibold">{title}</h1>
      <p className="max-w-md text-lg text-muted-foreground">{description}</p>
      {action}
    </section>
  );
}
