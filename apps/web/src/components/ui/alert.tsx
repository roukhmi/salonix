import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const alertVariants = cva(
  "flex animate-pop-in items-start gap-3 rounded-xl border px-4 py-3 text-[0.9375rem] leading-6",
  {
    variants: {
      tone: {
        info: "border-border bg-surface-muted text-foreground",
        success: "border-success/25 bg-success-soft text-success",
        error: "border-destructive/25 bg-destructive-soft text-destructive",
      },
    },
    defaultVariants: { tone: "info" },
  },
);

const ICONS = { info: Info, success: CircleCheck, error: CircleAlert } as const;

/**
 * Inline message. Errors are announced immediately (`role="alert"`), other tones politely
 * (`role="status"`).
 */
export function Alert({
  className,
  tone = "info",
  children,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  const Icon = ICONS[tone ?? "info"];
  return (
    <div
      data-slot="alert"
      role={tone === "error" ? "alert" : "status"}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
