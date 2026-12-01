import type { HeroSlide } from "@/components/marketing/hero-carousel";

/**
 * Home hero slides (decorative backgrounds behind the headline). To use photos, add licensed
 * files to apps/web/public/hero/ (your own with the salon's permission, or Unsplash / Pexels
 * licence; never photos copied from other websites) and set `src`, e.g. "/hero/salon-1.webp".
 * Slides without a photo show Salonix brand art in the given colour mood.
 */
export const HERO_SLIDES: ReadonlyArray<Pick<HeroSlide, "src" | "tone">> = [
  { src: null, tone: "rose" },
  { src: null, tone: "saffron" },
  { src: null, tone: "ink" },
];
