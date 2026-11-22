import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** 48 px tall, 16 px text (no zoom on iOS), invalid state from `aria-invalid`. */
export const inputClassName =
  "block h-12 w-full min-w-0 rounded-xl border border-input bg-surface px-4 text-base text-foreground shadow-[inset_0_1px_2px_rgb(42_23_32/0.04)] transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-ink-800 focus-visible:border-primary disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive aria-invalid:bg-destructive-soft/40";

export function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return (
    <input type={type} data-slot="input" className={cn(inputClassName, className)} {...props} />
  );
}
