// The Rails glyph (Miles, 23 Dec 2026): an R drawn as three rounded slanted
// bars, a long red one and a short blue and green pair. It replaces the
// nine-stroke glyph of 15 Dec 2026 (ui-jobs 1034) everywhere: the home hero
// (S1), the rail's home link (H1), the phone header (H2), the site footer (H9),
// the share cards, the feedback window's avatar and the pulse timeline's spine.
// The favicon, the apple icon, the X avatar and the static OG cards
// (scripts/generate-og.mjs) draw the same paths as files. Source:
// ~/Documents/rails-logo/rails-glyph-r.svg, with its translate dropped and the
// viewBox cropped to the paths' bounds.

import type { CSSProperties, Ref } from "react";

export const RAILS_GLYPH_VIEWBOX = "14.4 35.2 95.3 71.1";

export const RAILS_GLYPH_PATHS: { d: string; fill: string }[] = [
  {
    d: "M 21.762 35.288 C 19.342 35.288 17.136 36.517 15.864 38.575 C 14.592 40.634 14.481 43.155 15.564 45.319 L 43.7 102.41 C 44.882 104.773 47.261 106.287 49.903 106.243 C 50.01 106.241 50.117 106.232 50.224 106.223 L 50.234 106.243 L 58.793 106.243 C 61.212 106.243 63.418 105.009 64.69 102.95 C 65.962 100.892 66.078 98.371 64.996 96.207 L 36.859 39.121 C 36.275 37.952 35.399 37.004 34.341 36.343 C 33.284 35.682 32.046 35.309 30.743 35.293 L 30.738 35.288 L 30.656 35.288 L 21.762 35.288 Z",
    fill: "#d64033",
  },
  {
    d: "M 55.099 37.701 C 52.68 37.701 50.474 38.93 49.202 40.989 C 47.93 43.047 47.819 45.568 48.901 47.732 L 56.657 64.061 C 57.838 66.425 60.218 67.936 62.86 67.894 C 62.967 67.893 63.074 67.883 63.181 67.874 L 63.191 67.894 L 71.749 67.894 C 74.169 67.894 76.374 66.66 77.647 64.602 C 78.919 62.543 79.035 60.022 77.953 57.858 L 70.197 41.534 C 69.613 40.366 68.736 39.417 67.679 38.756 C 66.622 38.095 65.384 37.722 64.081 37.706 L 64.075 37.701 L 63.994 37.701 L 55.099 37.701 Z",
    fill: "#3f90d1",
  },
  {
    d: "M 84.575 68.554 C 82.155 68.554 79.949 69.783 78.677 71.841 C 77.405 73.9 77.294 76.42 78.377 78.585 L 87.237 95.865 C 88.419 98.229 90.798 99.723 93.44 99.699 C 93.548 99.698 93.655 99.688 93.761 99.678 L 93.772 99.699 L 102.33 99.699 C 104.75 99.699 106.955 98.464 108.227 96.406 C 109.499 94.347 109.615 91.827 108.533 89.662 L 99.672 72.387 C 99.088 71.218 98.212 70.27 97.154 69.609 C 96.097 68.948 94.859 68.575 93.556 68.559 L 93.551 68.554 L 93.469 68.554 L 84.575 68.554 Z",
    fill: "#00bd00",
  },
];

/** The glyph, sized by its className or style, or by width and height where
 *  there is no stylesheet (the share cards, drawn by satori). */
export function RailsGlyph({
  className,
  style,
  width,
  height,
  ref,
}: {
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  ref?: Ref<SVGSVGElement>;
}) {
  return (
    <svg
      ref={ref}
      width={width}
      height={height}
      viewBox={RAILS_GLYPH_VIEWBOX}
      className={className}
      style={style}
      aria-hidden="true"
    >
      {RAILS_GLYPH_PATHS.map(({ d, fill }) => (
        <path key={fill} d={d} fill={fill} />
      ))}
    </svg>
  );
}
