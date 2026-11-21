import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Always pass `htmlFor` (or wrap the control) so the field gets its accessible name. */
export function Label({ className, ...props }: ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn("block text-sm leading-6 font-semibold text-foreground", className)}
      {...props}
    />
  );
}
