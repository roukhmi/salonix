"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import type { Locale } from "@salonix/validation";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface GalleryPhoto {
  src: string;
  alt: string;
}

const GRID_TILES = 5;

/**
 * Salon photos (design system "Gallery" + "Lightbox"): a swipeable carousel on phones (scroll
 * snap, the next photo peeks, dots, never auto-advances) and a grid on wider screens (one large
 * + four, the last tile offering "See all N photos"). Every photo opens the full-screen viewer.
 */
export function SalonGallery({ photos, salonName }: { photos: GalleryPhoto[]; salonName: string }) {
  const t = useTranslations("salonPage");
  const locale = useLocale() as Locale;
  const n = (value: number) => formatNumber(value, locale);
  const [open, setOpen] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);
  const track = useRef<HTMLUListElement>(null);
  const carouselTriggers = useRef<(HTMLButtonElement | null)[]>([]);
  const gridTriggers = useRef<(HTMLButtonElement | null)[]>([]);
  const total = photos.length;

  // Carousel position from the scroll offset (negative in right-to-left layouts).
  const onScroll = useCallback(() => {
    const el = track.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    const step = first.offsetWidth + 12;
    setCurrent(Math.min(total - 1, Math.round(Math.abs(el.scrollLeft) / step)));
  }, [total]);

  function scrollTo(index: number) {
    const el = track.current;
    const item = el?.children[index] as HTMLElement | undefined;
    item?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  }

  function close() {
    const index = open;
    setOpen(null);
    if (index === null) return;
    // Return focus to the photo that opened the viewer (in the layout currently shown).
    if (window.matchMedia("(min-width: 768px)").matches) {
      gridTriggers.current[Math.min(index, GRID_TILES - 1)]?.focus();
    } else {
      carouselTriggers.current[index]?.focus();
    }
  }

  const openLabel = (index: number) => t("galleryOpen", { index: n(index + 1), total: n(total) });

  return (
    <>
      {/* Phones: carousel */}
      <div className="mt-5 md:hidden">
        <ul
          ref={track}
          onScroll={onScroll}
          className="-mx-4 flex snap-x snap-mandatory scroll-px-4 [scrollbar-width:none] gap-3 overflow-x-auto px-4 pb-2 motion-safe:scroll-smooth"
          aria-label={t("gallery")}
        >
          {photos.map((photo, index) => (
            <li key={photo.src} className="w-[86%] shrink-0 snap-start">
              <button
                type="button"
                ref={(node) => {
                  carouselTriggers.current[index] = node;
                }}
                onClick={() => setOpen(index)}
                aria-label={openLabel(index)}
                className="relative block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-skeleton"
              >
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  fill
                  unoptimized
                  sizes="86vw"
                  className="object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
        {total > 1 ? (
          <div className="mt-2 flex justify-center gap-1" role="group" aria-label={t("gallery")}>
            {photos.map((photo, index) => (
              <button
                key={photo.src}
                type="button"
                onClick={() => scrollTo(index)}
                aria-label={t("galleryDot", { index: n(index + 1), total: n(total) })}
                aria-current={index === current ? "true" : undefined}
                className="flex size-6 items-center justify-center"
              >
                <span
                  className={cn(
                    "block h-2 rounded-full transition-all duration-300",
                    index === current ? "w-5 bg-primary" : "w-2 bg-border-strong",
                  )}
                />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Tablet and desktop: one large photo + four */}
      <ul className="mt-5 hidden grid-cols-4 grid-rows-2 gap-3 md:grid">
        {photos.slice(0, GRID_TILES).map((photo, index) => {
          const last = index === GRID_TILES - 1 && total > GRID_TILES;
          return (
            <li
              key={photo.src}
              className={cn(index === 0 && "col-span-2 row-span-2", total === 1 && "col-span-4")}
            >
              <button
                type="button"
                ref={(node) => {
                  gridTriggers.current[index] = node;
                }}
                onClick={() => setOpen(index)}
                aria-label={last ? t("seeAllPhotos", { count: n(total) }) : openLabel(index)}
                className="group relative block size-full min-h-32 overflow-hidden rounded-2xl bg-skeleton"
              >
                <Image
                  src={photo.src}
                  alt={last ? "" : photo.alt}
                  fill
                  unoptimized
                  sizes={index === 0 ? "50vw" : "25vw"}
                  className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:group-hover:scale-100"
                />
                {last ? (
                  <span className="absolute inset-0 flex items-center justify-center bg-overlay px-3 text-center font-semibold text-on-overlay">
                    {t("seeAllPhotos", { count: n(total) })}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>

      {open !== null ? (
        <Lightbox
          photos={photos}
          index={open}
          onIndex={setOpen}
          onClose={close}
          label={t("lightboxLabel", { name: salonName })}
        />
      ) : null}
    </>
  );
}

function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
  label,
}: {
  photos: GalleryPhoto[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  label: string;
}) {
  const t = useTranslations("salonPage");
  const locale = useLocale() as Locale;
  const rtl = locale === "ar";
  const dialog = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<number | null>(null);
  const total = photos.length;
  const photo = photos[index];
  const previous = useCallback(() => onIndex((index - 1 + total) % total), [index, onIndex, total]);
  const next = useCallback(() => onIndex((index + 1) % total), [index, onIndex, total]);

  useEffect(() => {
    dialog.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      // The arrow moves to the photo on that side: in Arabic → is the previous photo.
      else if (event.key === "ArrowRight") (rtl ? previous : next)();
      else if (event.key === "ArrowLeft") (rtl ? next : previous)();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, onClose, previous, rtl]);

  function onPointerDown(event: PointerEvent) {
    swipeStart.current = event.clientX;
  }
  function onPointerUp(event: PointerEvent) {
    if (swipeStart.current === null) return;
    const dx = event.clientX - swipeStart.current;
    swipeStart.current = null;
    if (Math.abs(dx) < 50) return;
    // Swiping towards the reading end shows the next photo.
    const towardsEnd = rtl ? dx > 0 : dx < 0;
    (towardsEnd ? next : previous)();
  }

  if (!photo) return null;
  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      data-testid="lightbox"
      className="fixed inset-0 z-[70] flex animate-fade-in flex-col bg-overlay-strong text-on-overlay outline-none"
    >
      <div className="flex items-center justify-between gap-4 p-4">
        <p className="tabular-nums" aria-live="polite">
          {t("lightboxCounter", {
            index: formatNumber(index + 1, locale),
            total: formatNumber(total, locale),
          })}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("lightboxClose")}
          className="inline-flex size-11 items-center justify-center rounded-full bg-overlay-control transition-colors hover:bg-overlay-control-hover"
        >
          <X aria-hidden="true" className="size-6" />
        </button>
      </div>
      <div
        className="relative flex-1 touch-pan-y select-none"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <div key={photo.src} className="absolute inset-4 animate-step-in">
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            unoptimized
            sizes="100vw"
            className="object-contain"
          />
        </div>
        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={previous}
              aria-label={t("lightboxPrevious")}
              className="absolute start-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-overlay-control transition-colors hover:bg-overlay-control-hover"
            >
              <ChevronLeft aria-hidden="true" className="size-6 rtl:-scale-x-100" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label={t("lightboxNext")}
              className="absolute end-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-overlay-control transition-colors hover:bg-overlay-control-hover"
            >
              <ChevronRight aria-hidden="true" className="size-6 rtl:-scale-x-100" />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
