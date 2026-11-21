import type { SVGProps } from "react";

/**
 * The eight-point star (khatam) of Moroccan zellige: two overlapping squares. Used as the
 * Salonix mark and as an ornament. Decorative: hidden from assistive technology.
 */
export function Khatam({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className} {...props}>
      <path d="M7 7h18v18H7z" fill="currentColor" />
      <path d="M16 3.3 28.7 16 16 28.7 3.3 16z" fill="currentColor" />
      <circle cx="16" cy="16" r="4.2" fill="var(--khatam-center, #fff)" />
    </svg>
  );
}
