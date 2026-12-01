import type { HeroSlide } from "@/components/marketing/hero-carousel";

/**
 * Home hero slides (decorative backgrounds behind the headline), from apps/web/public/hero/.
 * Only licensed photos: your own with the salon's permission, or the free Unsplash / Pexels
 * licence; never photos copied from other websites. Credits: docs/design/photo-credits.md.
 * A slide with `src: null` shows Salonix brand art in its colour mood.
 */
export const HERO_SLIDES: ReadonlyArray<Pick<HeroSlide, "src" | "tone">> = [
  // Guilherme Petri, Unsplash (PtOfbGkU3uI): rose salon chairs, white counter and mirror.
  { src: "/hero/salon-rose-chairs.jpg", tone: "rose" },
  // Adam Winger, Unsplash (FkAZqQJTbXM): stylist blow-drying a client's hair.
  { src: "/hero/stylist-blow-dry.jpg", tone: "saffron" },
  // Waves Barbershop, Unsplash (qIRQSs-ziyc): warm-lit barbershop with barber chairs.
  { src: "/hero/barbershop-warm.jpg", tone: "ink" },
  // Waves Barbershop, Unsplash (QmH_pfIuojQ): sunlit row of barber chairs and wooden mirrors.
  { src: "/hero/barbershop-sunlit.jpg", tone: "saffron" },
];
