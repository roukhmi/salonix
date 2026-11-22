import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// `title` is the visible card heading (a node), not the HTML title attribute.
interface ChoiceCardProps extends Omit<ComponentProps<"input">, "type" | "title"> {
  type: "radio" | "checkbox";
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  compact?: boolean;
}

/**
 * A radio or checkbox inside a large clickable card (≥ 44 px). The native input stays in the
 * accessibility tree and keeps keyboard behaviour; the card shows checked and focus states.
 */
export function ChoiceCard({
  type,
  title,
  description,
  icon,
  compact = false,
  className,
  ...inputProps
}: ChoiceCardProps) {
  return (
    <label
      className={cn(
        "group relative flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border-strong bg-surface transition-colors hover:border-input",
        "has-checked:border-primary has-checked:bg-primary-soft has-checked:shadow-[inset_0_0_0_1px_var(--primary)]",
        "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
        compact ? "items-center px-3.5 py-2.5" : "p-4",
        className,
      )}
    >
      <input
        type={type}
        className={cn(
          "size-5 shrink-0 cursor-pointer accent-primary focus-visible:outline-none",
          compact ? "" : "mt-0.5",
        )}
        {...inputProps}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 leading-6 font-semibold text-foreground">
          {icon}
          {title}
        </span>
        {description ? (
          <span className="mt-0.5 block text-sm leading-5 text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}
