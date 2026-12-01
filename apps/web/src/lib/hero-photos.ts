import type { HeroSlide } from "@/components/marketing/hero-carousel";

/**
 * Home hero slides (decorative backgrounds behind the headline), from apps/web/public/hero/,
 * alternating women's salons and men's barbering. Only licensed photos: your own with the
 * salon's permission, or the free Unsplash / Pexels licence; never photos copied from other
 * websites. Credits: docs/design/photo-credits.md. A slide with `src: null` shows brand art.
 */
export const HERO_SLIDES: ReadonlyArray<Pick<HeroSlide, "src" | "tone">> = [
  // Guilherme Petri, Unsplash (PtOfbGkU3uI): rose salon chairs, white counter and mirror.
  { src: "/hero/salon-rose-chairs.jpg", tone: "rose" },
  // César Badilla Miranda, Unsplash (t34TLxxmwws): barber trimming a man's beard.
  { src: "/hero/men-beard-trim.jpg", tone: "ink" },
  // Adam Winger, Unsplash (FkAZqQJTbXM): stylist blow-drying a client's hair.
  { src: "/hero/stylist-blow-dry.jpg", tone: "saffron" },
  // William Argueta, Unsplash (1Wxm71sR51s): barber shaping a fade with clippers.
  { src: "/hero/men-fade-clipper.jpg", tone: "ink" },
  // Waves Barbershop, Unsplash (qIRQSs-ziyc): warm-lit barbershop with barber chairs.
  { src: "/hero/barbershop-warm.jpg", tone: "saffron" },
  // John Karlo Mendoza, Unsplash (idzUojjazCg): barber cutting a man's hair with scissors.
  { src: "/hero/men-scissor-cut.jpg", tone: "ink" },
];
