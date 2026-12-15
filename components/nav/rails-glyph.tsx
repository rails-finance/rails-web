// The Rails glyph (Miles, 15 Dec 2026; ui-jobs 1034). The full glyph, nine
// round-capped strokes in three groups (viewBox 170.22 × 125: 8-wide strokes,
// 6 apart, 9 between the warm and blue groups), is the mark wherever it has
// room: the home hero (S1, with its gather), the rail's home link (H1), the
// phone header (H2), the site footer (H9) and the share cards. The mini glyph,
// three strokes with a gradient each (viewBox 60 × 56), is the small mark: the
// feedback window's avatar and the pulse timeline's spine. The favicon, the X
// avatar and the static OG cards draw the same geometry as files. Sources:
// ~/Documents/rails-logo/rails-glyph{,-small}.svg.

import { useId, type CSSProperties, type Ref } from "react";

// [x1, y1, x2, y2, stroke, gather]: each group runs light to dark, left to
// right. `gather` is the stroke's starting offset along its own slant for the
// hero's entrance, in viewBox units (+ down the stroke, - up it); one unit is
// 0.7px at the hero's 120px, so 14 to 35px on screen.
const FULL: [number, number, number, number, string, number][] = [
  [4, 4, 58.52, 121, "#F59A38", -50],
  [19.45, 4, 73.97, 121, "#CF6A2C", 30],
  [34.89, 4, 89.41, 121, "#A92D1E", -20],
  [57.37, 12, 77.53, 55.25, "#0A8CFF", 45],
  [72.82, 12, 92.97, 55.25, "#2F6BFF", -35],
  [88.27, 12, 108.42, 55.25, "#0A3CFF", 25],
  [113.49, 66.13, 135.33, 113, "#7CD453", -40],
  [128.93, 66.13, 150.78, 113, "#52A83A", 20],
  [144.38, 66.13, 166.22, 113, "#377A24", 38],
];

/** The full glyph, sized by its className or style, or by width and height
 *  where there is no stylesheet (the share cards, drawn by satori). With
 *  `gather` each stroke glides along its slant into place while fading in
 *  (`.glyph-gather` in globals.css); the settled frame is the static glyph. */
export function RailsGlyphFull({
  className,
  style,
  width,
  height,
  gather = false,
  ref,
}: {
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  gather?: boolean;
  ref?: Ref<SVGSVGElement>;
}) {
  return (
    <svg
      ref={ref}
      width={width}
      height={height}
      viewBox="0 0 170.22 125"
      className={gather ? `glyph-gather ${className ?? ""}` : className}
      style={style}
      fill="none"
      aria-hidden="true"
    >
      {FULL.map(([x1, y1, x2, y2, stroke, offset], i) => {
        const len = Math.hypot(x2 - x1, y2 - y1);
        const vars = gather
          ? ({
              "--gx": `${(((x2 - x1) / len) * offset).toFixed(1)}px`,
              "--gy": `${(((y2 - y1) / len) * offset).toFixed(1)}px`,
              "--gd": `${i * 50}ms`,
            } as CSSProperties)
          : undefined;
        return (
          <line
            key={stroke}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeWidth={8}
            strokeLinecap="round"
            style={vars}
          />
        );
      })}
    </svg>
  );
}

/** The mini glyph, `size` px wide. Its gradient ids are unique per instance,
 *  since a page can draw several (the pulse spine draws one per entry). */
export function RailsGlyphMini({ size }: { size: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg width={size} height={(size * 56) / 60} viewBox="0 0 60 56" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`rg-warm-${id}`} gradientUnits="userSpaceOnUse" x1="8" y1="8" x2="27" y2="48">
          <stop offset="0" stopColor="#F59A38" />
          <stop offset="1" stopColor="#A92D1E" />
        </linearGradient>
        <linearGradient id={`rg-blue-${id}`} gradientUnits="userSpaceOnUse" x1="29" y1="8" x2="34" y2="18">
          <stop offset="0" stopColor="#0A8CFF" />
          <stop offset="1" stopColor="#0A3CFF" />
        </linearGradient>
        <linearGradient id={`rg-green-${id}`} gradientUnits="userSpaceOnUse" x1="45" y1="26" x2="52" y2="40">
          <stop offset="0" stopColor="#7CD453" />
          <stop offset="1" stopColor="#377A24" />
        </linearGradient>
      </defs>
      <line x1="8" y1="8" x2="27" y2="48" stroke={`url(#rg-warm-${id})`} strokeWidth={9} strokeLinecap="round" />
      <line x1="29" y1="8" x2="34" y2="18" stroke={`url(#rg-blue-${id})`} strokeWidth={9} strokeLinecap="round" />
      <line x1="45" y1="26" x2="52" y2="40" stroke={`url(#rg-green-${id})`} strokeWidth={9} strokeLinecap="round" />
    </svg>
  );
}
