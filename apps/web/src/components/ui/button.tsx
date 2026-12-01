import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Pill buttons, at least 44 px tall (A11Y-08). Use `buttonVariants()` to style links that look
 * like buttons (`<Link className={buttonVariants()}>`), so navigation stays a real link.
 */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-full text-center font-semibold transition-[background-color,color,border-color,box-shadow,scale] duration-200 select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-60 motion-reduce:active:scale-100 [&_svg]:size-[1.125em] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground shadow-soft hover:bg-primary-hover active:bg-primary-hover",
        secondary:
          "border border-border-strong bg-surface text-foreground hover:border-input hover:bg-surface-muted",
        ghost: "text-foreground hover:bg-surface-muted",
        inverse: "bg-inverse-foreground text-inverse hover:bg-saffron-200",
        "inverse-outline":
          "border border-inverse-muted/50 text-inverse-foreground hover:border-inverse-foreground hover:bg-white/10",
        link: "rounded-md text-primary underline-offset-4 hover:underline",
      },
      size: {
        md: "min-h-11 px-5 py-2 text-[0.9375rem]",
        lg: "min-h-12 px-6 py-2.5 text-base",
        icon: "size-11",
        inline: "min-h-11 px-1",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
