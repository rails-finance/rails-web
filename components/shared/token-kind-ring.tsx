// The ring round a token icon, naming the kind of token the mark stands for.
// Pendle's PT and YT wear Pendle's PT green or YT blue (`--color-pendle-*`,
// app/globals.css), the colours the Pendle app gives the two tokens and the
// ring Aave draws round PT collateral, so a reader coming from either sees the
// same split. Polaris's fpETH, vpETH and svpETH wear pETH's mark inside a ring
// (ui-jobs 871): fpETH, the floor part, a ring in the muted-text grey (rb-500);
// vpETH, the part above the floor, a ring in purple, the hue of pETH's mark;
// svpETH, staked vpETH, vpETH's ring. From 20px each also wears its symbol's
// prefix as a letter stamp top-right, "f", "v" or "sv", in its ring's hue, a
// corner the spine's badges leave free; below 20px svpETH keeps a purple disc
// there instead, and the caller sets the symbol beside the icon (the protocol
// map's amounts). Pendle's rings start at 20px; Polaris's are drawn at every
// size, 1px wide below 20px, since the mark alone would read as pETH.
//
// The ring sits inside the icon's box, the mark shrunk to fit with a gap of
// page ground between them, so a ringed node keeps the footprint of a bare one
// and the corner badges sit on top of it. Pendle's LP and SY take no ring; the
// flank unit names them.

import type { ReactNode } from "react";

export type TokenKindRing = "pt" | "yt" | "fpeth" | "vpeth" | "svpeth";

const RING_CLASS: Record<TokenKindRing, string> = {
  pt: "border-pendle-pt-ink dark:border-pendle-pt",
  yt: "border-pendle-yt-ink dark:border-pendle-yt",
  fpeth: "border-rb-500",
  vpeth: "border-purple-600 dark:border-purple-400",
  svpeth: "border-purple-600 dark:border-purple-400",
};

/** The flank unit's text in the ring's hue: the -ink shade in light mode,
 *  the hue in dark. */
export const RING_UNIT_CLASS: Record<TokenKindRing, string> = {
  pt: "text-pendle-pt-ink dark:text-pendle-pt",
  yt: "text-pendle-yt-ink dark:text-pendle-yt",
  fpeth: "text-rb-500",
  vpeth: "text-purple-600 dark:text-purple-400",
  svpeth: "text-purple-600 dark:text-purple-400",
};

/** The ring's width and gap at an icon of `size` px: about 8% of the
 *  diameter for the ring (3px at 32, 2px at 20, 1px below 20), 1px of ground
 *  inside it. */
function ringMetrics(size: number) {
  const width = size < 20 ? 1 : Math.round(size * 0.08);
  return { width, gap: 1, inner: size - 2 * (width + 1) };
}

/** The mark's size inside a ring on an icon of `size` px. */
export const kindRingInner = (size: number) => ringMetrics(size).inner;

/** A ring of `size` px round `children`, a mark drawn at kindRingInner(size).
 *  A `fluid` ring may narrow below `size` with its box, keeping its circle. */
export function KindRing({
  ring,
  size,
  fluid = false,
  children,
}: {
  ring: TokenKindRing;
  size: number;
  fluid?: boolean;
  children: ReactNode;
}) {
  const { width } = ringMetrics(size);
  return (
    <span
      className={`relative inline-flex ${fluid ? "min-w-0 max-w-full" : "shrink-0"} items-center justify-center rounded-full border-solid ${RING_CLASS[ring]}`}
      style={
        fluid
          ? { width: size, aspectRatio: "1", borderWidth: width }
          : { width: size, height: size, borderWidth: width }
      }
      data-anatomy="L3.1"
      data-kind-ring={ring}
    >
      {children}
      {STAMP[ring] && size >= STAMP_FROM ? (
        <LetterStamp ring={ring} size={size} offset={width} />
      ) : (
        ring === "svpeth" && <StakedMark size={size} offset={width} />
      )}
    </span>
  );
}

/** The smallest icon that wears a Polaris split token's letter stamp. */
const STAMP_FROM = 20;

/** Each Polaris split token's stamp: its symbol's prefix on pETH. */
const STAMP: Partial<Record<TokenKindRing, string>> = { fpeth: "f", vpeth: "v", svpeth: "sv" };

/** A Polaris split token's letter stamp: its prefix in the ring's hue on page
 *  ground, ringed in the same hue, at the icon's top-right corner. */
function LetterStamp({ ring, size, offset }: { ring: TokenKindRing; size: number; offset: number }) {
  const h = Math.max(13, Math.round(size * 0.55));
  return (
    <span
      className={`absolute inline-flex items-center justify-center rounded-full border font-semibold leading-none ${RING_UNIT_CLASS[ring]} ${RING_CLASS[ring]}`}
      style={{
        top: -offset - 2,
        right: -offset - 3,
        height: h,
        minWidth: h,
        paddingInline: Math.max(1, Math.round(size * 0.06)),
        fontSize: Math.max(10, Math.round(size * 0.42)),
        background: "var(--spine-ground, var(--background))",
      }}
      data-kind-stamp={STAMP[ring]}
      data-anatomy="L3.4"
      aria-hidden
    >
      {STAMP[ring]}
    </span>
  );
}

/** svpETH's staked mark below STAMP_FROM: a disc in the ring's purple at the
 *  icon's top-right corner, with the corner badges' ring of page ground. It
 *  tells svpETH from vpETH where the letter stamp would be too small to read.
 *  `offset` is the ring's width: the disc is placed against the icon's box,
 *  outside the border. */
function StakedMark({ size, offset }: { size: number; offset: number }) {
  const d = Math.max(6, Math.round(size * 0.36));
  return (
    <span
      className="absolute inline-flex rounded-full bg-purple-600 dark:bg-purple-400"
      style={{
        top: -offset,
        right: -offset,
        width: d,
        height: d,
        boxShadow: "0 0 0 1.5px var(--spine-ground, var(--background))",
      }}
      data-staked-mark=""
      aria-hidden
    />
  );
}
