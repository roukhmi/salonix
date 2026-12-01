import { Cormorant_Garamond, El_Messiri, Figtree, IBM_Plex_Sans_Arabic } from "next/font/google";

/**
 * Self-hosted at build time by next/font (no request to Google at runtime).
 *  - Cormorant Garamond: Latin display serif, high contrast and light — editorial and elegant.
 *  - Figtree: Latin text face, friendly and very legible on small screens.
 *  - IBM Plex Sans Arabic: Arabic text face built for interfaces; Naskh-influenced shapes keep
 *    long text readable, and four weights (400–700) give a real hierarchy.
 *  - El Messiri: Arabic display face whose rounded calligraphic forms pair with Cormorant in headings.
 * Arabic files are not preloaded: they are only downloaded on pages that contain Arabic text
 * (unicode-range), so French and English pages never pay for them.
 */
const cormorant = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  variable: "--font-figtree",
  display: "swap",
});

const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-arabic",
  display: "swap",
  preload: false,
});

const messiri = El_Messiri({
  subsets: ["arabic"],
  variable: "--font-messiri",
  display: "swap",
  preload: false,
});

export const fontVariables = [cormorant, figtree, plexArabic, messiri]
  .map((font) => font.variable)
  .join(" ");
