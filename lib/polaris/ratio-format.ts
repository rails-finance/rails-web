// Polaris collateral ratios, stated one way on every surface: the card, its
// (i), the rows' chip and metric, the market notes' Polaris cells and the
// export all format through here.
//
// Two rules. Above POLARIS_RATIO_CEILING_PCT a ratio says ">10k%": a
// CDP whose debt is a few units against a large collateral has a ratio in the
// millions, and the digits past the ceiling carry nothing a reader can use
// while they swing with every block. Below it the figure carries the site's
// thousands separators ("1,917.7%"), and where rounding to the chosen grain
// would put a ratio on the minimum while it sits under or over it (114.95%
// against 115%), one more decimal is kept until the two read apart.

import { numberText } from "../utils/format.ts";

/** The ceiling, as a percentage. */
export const POLARIS_RATIO_CEILING_PCT = 10_000;

const fixed = (n: number, d: number): string => numberText(n, { minimumFractionDigits: d, maximumFractionDigits: d });

/** A ratio given as a percentage (114.95 means 114.95%). `decimals` is the
 *  surface's own grain; `minPct`, where given, is the minimum it is read
 *  against, and the grain widens (up to two decimals) until the two differ. */
export function formatPolarisRatioPct(pct: number, decimals = 1, minPct?: number): string {
  if (!Number.isFinite(pct)) return "—";
  if (pct > POLARIS_RATIO_CEILING_PCT) return `>${POLARIS_RATIO_CEILING_PCT / 1000}k%`;
  let d = decimals;
  if (minPct != null && pct !== minPct) {
    while (d < 2 && fixed(pct, d) === fixed(minPct, d)) d++;
  }
  return `${fixed(pct, d)}%`;
}

/** The same, for a ratio given as a fraction (1.1495 means 114.95%). */
export const formatPolarisRatio = (fraction: number, decimals = 1, minFraction?: number): string =>
  formatPolarisRatioPct(fraction * 100, decimals, minFraction != null ? minFraction * 100 : undefined);

/** The market's mode and ratios as one read states them: the head read on a
 *  position page, the market board on a listing. `mcr` is the floor in every
 *  mode; `defensiveMcr` is what opening a new position needs in defensive
 *  mode (rails-ops TO-DO-polaris-scoping.md §5, "Modes, per market"). */
export interface PolarisFloorRead {
  defensiveMode: boolean;
  mcr: number;
  defensiveMcr: number;
}

/** The words after the floor line's middle dot while the market is in
 *  defensive mode. One constant, so the wording is a one-line change. */
export const POLARIS_DEFENSIVE_FLOOR_NOTE = "defensive mode";

/** The ratio headline's floor line, one for the card and the listing row:
 *  the minimum at the grain it is set in ("Minimum ratio 115%"), and in
 *  defensive mode the note after a middle dot
 *  ("Minimum ratio 115% · defensive mode"). */
export function polarisFloorWords(
  mcr: number,
  /** Null where the mode was not read: no mode is stated. */
  defensive: boolean | null,
): { floor: string; mode: string | null; text: string } {
  const floor = `Minimum ratio ${Number((mcr * 100).toFixed(1))}%`;
  const mode = defensive ? POLARIS_DEFENSIVE_FLOOR_NOTE : null;
  return { floor, mode, text: mode ? `${floor} · ${mode}` : floor };
}

/** The floor from a read, and its line. The floor is MCR in every mode.
 *  Null without a read. */
export function polarisFloorLine(
  read: PolarisFloorRead | null | undefined,
): { mcr: number; defensive: boolean; floor: string; mode: string | null; text: string } | null {
  if (!read) return null;
  return { mcr: read.mcr, defensive: read.defensiveMode, ...polarisFloorWords(read.mcr, read.defensiveMode) };
}
