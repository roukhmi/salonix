"use client";

import { ChevronDown, Pause, Play } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface HeroSlide {
  /** A licensed photo in /public (see src/lib/hero-photos.ts), or null for brand art. */
  src: string | null;
  alt: string;
  /** Colour mood used when there is no photo (and as the photo's tint). */
  tone: "rose" | "saffron" | "ink";
}

const INTERVAL_MS = 7000;
const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const TONES: Record<HeroSlide["tone"], string> = {
  rose: "bg-[radial-gradient(120%_90%_at_85%_30%,var(--rose-100),transparent_60%),linear-gradient(135deg,var(--sand-50),var(--sand-100))]",
  saffron:
    "bg-[radial-gradient(120%_90%_at_80%_40%,var(--saffron-200),transparent_60%),linear-gradient(135deg,var(--sand-50),var(--sand-200))]",
  ink: "bg-[radial-gradient(120%_90%_at_80%_35%,var(--rose-200),transparent_55%),linear-gradient(135deg,var(--sand-100),var(--sand-300))]",
};

/**
 * Full-bleed home hero: slides crossfade with a slow zoom behind the headline. It auto-advances
 * only while visible, can be paused (WCAG 2.2.2), pauses while hovered or focused, and stays on
 * the first slide under reduced motion. Progress dashes double as slide pickers.
 */
export function HeroCarousel({
  slides,
  art,
  children,
  labels,
  scrollTarget,
}: {
  slides: HeroSlide[];
  /** Decorative brand art shown on slides without a photo. */
  art: ReactNode;
  children: ReactNode;
  /** Plain strings (a server page cannot pass functions to this client component). */
  labels: { pause: string; play: string; explore: string; slides: string[] };
  scrollTarget: string;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
  const section = useRef<HTMLElement>(null);
  const count = slides.length;
  const running = count > 1 && !paused && !held && !reduced;

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setIndex((value) => (value + 1) % count), INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [running, index, count]);

  return (
    <section
      ref={section}
      aria-labelledby="hero-title"
      aria-roledescription="carousel"
      className="relative isolate -mt-20 flex min-h-[38rem] items-center overflow-hidden pt-20 lg:min-h-[46rem]"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={(event) => {
        if (!section.current?.contains(event.relatedTarget as Node | null)) setHeld(false);
      }}
    >
      {/* Slides */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {slides.map((slide, i) => (
          <div
            key={`${slide.src ?? slide.tone}-${i}`}
            className={cn(
              "absolute inset-0 transition-opacity duration-[1200ms] ease-out",
              i === index ? "opacity-100" : "opacity-0",
            )}
          >
            <div
              className={cn(
                "absolute inset-0",
                TONES[slide.tone],
                i === index && !reduced && "animate-[hero-zoom_8s_ease-out_both]",
              )}
            >
              {slide.src ? (
                <Image
                  src={slide.src}
                  alt=""
                  fill
                  priority={i === 0}
                  sizes="100vw"
                  className="object-cover"
                />
              ) : (
                <>
                  <div className="absolute inset-0 pattern-zellige [mask-image:linear-gradient(to_left,black,transparent_75%)] opacity-60 rtl:[mask-image:linear-gradient(to_right,black,transparent_75%)]" />
                  <div className="absolute inset-y-0 end-0 hidden w-[48%] items-center justify-center lg:flex">
                    {art}
                  </div>
                </>
              )}
            </div>
          </div>
        ))}
        {/* Legibility wash from the reading start */}
        <div className="absolute inset-0 bg-background/80 lg:bg-transparent lg:bg-gradient-to-r lg:from-background lg:from-30% lg:via-background/75 lg:via-55% lg:to-transparent lg:to-80% lg:rtl:bg-gradient-to-l" />
      </div>

      <div className="relative container-page w-full py-16 lg:py-24">{children}</div>

      {/* Scroll hint */}
      <a
        href={`#${scrollTarget}`}
        className="group absolute start-[max(1rem,calc((100%-74rem)/2+1rem))] bottom-6 hidden items-center gap-3 text-sm text-muted-foreground sm:flex"
      >
        <span className="inline-flex size-11 items-center justify-center rounded-full border border-border-strong bg-background/70 backdrop-blur transition-transform group-hover:translate-y-0.5 motion-safe:animate-[hero-hint_2.4s_ease-in-out_infinite]">
          <ChevronDown aria-hidden="true" className="size-5" />
        </span>
        {labels.explore}
      </a>

      {/* Controls: pause + progress dashes */}
      {count > 1 ? (
        <div className="absolute end-[max(1rem,calc((100%-74rem)/2+1rem))] bottom-6 flex items-center gap-3">
          {!reduced ? (
            <button
              type="button"
              onClick={() => setPaused((value) => !value)}
              aria-label={paused ? labels.play : labels.pause}
              className="inline-flex size-11 items-center justify-center rounded-full bg-background/70 text-foreground backdrop-blur transition-colors hover:bg-background"
            >
              {paused ? (
                <Play aria-hidden="true" className="size-4" />
              ) : (
                <Pause aria-hidden="true" className="size-4" />
              )}
            </button>
          ) : null}
          <div className="flex items-center" role="group" aria-label={labels.slides[index]}>
            {slides.map((slide, i) => (
              <button
                key={`dash-${i}`}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={labels.slides[i]}
                aria-current={i === index ? "true" : undefined}
                className="flex size-11 items-center justify-center"
              >
                <span className="relative block h-0.5 w-8 overflow-hidden rounded-full bg-foreground/25">
                  {i === index ? (
                    <span
                      key={`${index}-${paused || held}`}
                      className={cn(
                        "absolute inset-y-0 start-0 bg-foreground",
                        running ? "animate-[hero-progress_7s_linear_both]" : "w-full",
                      )}
                    />
                  ) : null}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
