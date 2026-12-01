import type { CSSProperties } from "react";

/**
 * Staggered entrance for list items (used with `animate-rise`): each item starts a little after
 * the previous one, capped so long lists and "load more" pages never wait. Animations are turned
 * off globally under `prefers-reduced-motion` (globals.css).
 */
export function stagger(index: number, stepMs = 40): CSSProperties {
  return { animationDelay: `${Math.min(index % 12, 10) * stepMs}ms` };
}
