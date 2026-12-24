// The Rails glyph (Miles, 23 Dec 2026): an R of three slanted bars, red, blue
// and green, each drawn as stacked faces, some translucent. It is the mark
// everywhere: the home hero (S1), the chrome's toggle for the wallet panel
// (H15.1) and the panel's close, the site footer (H9), the share cards, the feedback window's avatar and
// the pulse timeline's spine. The favicon, the apple icon, the X avatar and the
// static OG cards (scripts/generate-og.mjs) draw the same markup as files.
// Source: ~/Documents/rails-logo/rails-glyph-r-3d.svg, its markup kept, the
// viewBox cropped to the drawn bounds. The translucent faces take some of the
// background's colour, so the mark reads a little darker on the dark theme.

import { useId, type CSSProperties, type Ref } from "react";
import { RAILS_GLYPH_MARKUP, RAILS_GLYPH_VIEWBOX, railsGlyphSvg } from "@/components/nav/rails-glyph-markup";

/** The glyph, sized by its className or style, or by width. */
export function RailsGlyph({
  className,
  style,
  width,
  ref,
}: {
  className?: string;
  style?: CSSProperties;
  width?: number;
  ref?: Ref<SVGSVGElement>;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg
      ref={ref}
      width={width}
      viewBox={RAILS_GLYPH_VIEWBOX}
      className={className}
      style={style}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: RAILS_GLYPH_MARKUP.replaceAll("__ID__", `rg${id}-`) }}
    />
  );
}

/** The glyph as an <img> for satori, `height` px tall. */
export function RailsGlyphImage({ height }: { height: number }) {
  const width = Math.round((height * 866) / 560);
  // eslint-disable-next-line @next/next/no-img-element -- satori draws <img>, not next/image
  return <img src={`data:image/svg+xml;base64,${btoa(railsGlyphSvg())}`} width={width} height={height} alt="" />;
}
