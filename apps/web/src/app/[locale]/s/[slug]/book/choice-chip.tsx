import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A radio styled as a chip (dates, times). The native input stays focusable and announced;
 * the label shows the checked and keyboard-focus states and is at least 44 px tall.
 */
export function ChoiceChip({
  children,
  className,
  ...inputProps
}: Omit<ComponentProps<"input">, "type" | "children"> & { children: ReactNode }) {
  return (
    <label
      className={cn(
        "relative flex min-h-11 min-w-11 cursor-pointer flex-col items-center justify-center rounded-xl border border-border-strong bg-surface px-3 py-2 text-center leading-tight transition-colors hover:border-input",
        "has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground",
        "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
        "has-disabled:cursor-not-allowed has-disabled:opacity-60",
        className,
      )}
    >
      <input type="radio" className="sr-only" {...inputProps} />
      {children}
    </label>
  );
}
