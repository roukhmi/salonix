import { useId } from "react";
import { cn } from "@/lib/utils";

/** Horseshoe arch (Moroccan doorway): an arc of more than 180° standing on two straight sides. */
function horseshoe(cx: number, cy: number, r: number, halfOpening: number, bottom: number) {
  const springY = cy + Math.sqrt(r * r - halfOpening * halfOpening);
  const left = cx - halfOpening;
  const right = cx + halfOpening;
  return `M${left} ${bottom}V${springY.toFixed(1)}A${r} ${r} 0 1 1 ${right} ${springY.toFixed(1)}V${bottom}Z`;
}

function star(cx: number, cy: number, size: number) {
  const h = size / 2;
  const d = h * 0.72;
  return `M${cx - d} ${cy - d}h${2 * d}v${2 * d}h${-2 * d}z M${cx} ${cy - h}L${cx + h} ${cy}L${cx} ${cy + h}L${cx - h} ${cy}z`;
}

/**
 * Hero illustration: a rose horseshoe arch framing a zellige window and a large khatam star,
 * with a saffron sun. Purely graphic (no photos of people in Phase 1) and decorative.
 */
export function HeroArt({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 420 460"
      aria-hidden="true"
      focusable="false"
      className={cn("h-auto w-full", className)}
    >
      <defs>
        <linearGradient id={`${id}-rose`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#b83c66" />
          <stop offset="1" stopColor="#6c1b3c" />
        </linearGradient>
        <pattern id={`${id}-tiles`} width="28" height="28" patternUnits="userSpaceOnUse">
          <rect width="28" height="28" fill="#f8f1ea" />
          <path
            d={star(14, 14, 18)}
            fill="none"
            stroke="#85224a"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <circle cx="330" cy="86" r="50" fill="#e9a93a" />
      <circle cx="330" cy="86" r="50" fill="none" stroke="#f3c467" strokeWidth="10" opacity="0.5" />
      <path d={horseshoe(210, 205, 150, 126, 460)} fill={`url(#${id}-rose)`} />
      <path
        d={horseshoe(210, 205, 150, 126, 460)}
        fill="none"
        stroke="#2a1720"
        strokeOpacity="0.15"
        strokeWidth="2"
      />
      <path d={horseshoe(210, 222, 106, 88, 460)} fill={`url(#${id}-tiles)`} />
      <path d={star(210, 318, 104)} fill="#85224a" />
      <circle cx="210" cy="318" r="19" fill="#f8f1ea" />
      <path d={star(210, 318, 24)} fill="#e9a93a" />
      <path d={star(58, 120, 30)} fill="#e9a93a" />
      <path d={star(372, 262, 20)} fill="#f0bccb" />
      <path d={star(40, 330, 16)} fill="#85224a" opacity="0.5" />
      <rect x="40" y="446" width="340" height="14" rx="7" fill="#2a1720" opacity="0.08" />
    </svg>
  );
}

/** Stacked arch outlines for dark sections. */
export function ArchOutlines({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 320"
      aria-hidden="true"
      focusable="false"
      className={cn("h-auto w-full", className)}
    >
      <g fill="none" strokeWidth="2">
        <path d={horseshoe(110, 140, 78, 64, 320)} stroke="#f3c467" strokeOpacity="0.9" />
        <path d={horseshoe(180, 120, 92, 76, 320)} stroke="#f0bccb" strokeOpacity="0.85" />
        <path d={horseshoe(250, 140, 78, 64, 320)} stroke="#f3c467" strokeOpacity="0.9" />
      </g>
      <path d={star(180, 200, 70)} fill="#f3c467" />
      <circle cx="180" cy="200" r="13" fill="#2a1720" />
      <path d={star(110, 236, 26)} fill="#f0bccb" opacity="0.8" />
      <path d={star(250, 236, 26)} fill="#f0bccb" opacity="0.8" />
    </svg>
  );
}
