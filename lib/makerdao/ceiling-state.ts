// How a MakerDAO ilk's ceiling behaves (the system page's Ceiling column, the
// ilk page's subtitle). Pure: no imports (scripts/test/makerdao-ilk-page.test.mjs).
//
//   auto    — the DssAutoLine maintains `line`; its cap is the real limit.
//   fixed   — `line` is a constant only a governance spell moves.
//   stusds  — stUSDS sets `line` from its deposits less auction debt, under a
//             governance cap (StUsds._setLine, sky-ecosystem/stusds).
//   closed  — `line` is 0 while debt is outstanding: the ilk is wound down.
//   dormant — no line, no debt.

export type MakerCeilingState = "auto" | "fixed" | "stusds" | "closed" | "dormant";

/** The one ilk whose `line` stUSDS sets. StUsds reads its ilk from
 *  `clip.ilk()`; one exists. */
export const STUSDS_ILK = "LSEV2-SKY-A";

/** The StUsds contract (Sky chainlog `STUSDS`). It calls `vat.file(ilk,
 *  "line")`, so it can set the line only while it is a ward of the Vat. */
export const STUSDS_ADDRESS = "0x99CD4Ec3f88A45940936F469E4bB72A2A701EEB9";

const ZERO = BigInt(0);

/** The state from the ilk's autoline entry, `line`, `Art` and whether stUSDS
 *  is a Vat ward (`Vat.wards(STUSDS_ADDRESS) == 1`). stUSDS's ilk takes its
 *  state only while stUSDS is a ward, no autoline runs and a line stands. */
export function ceilingStateOf(
  ilk: string,
  autoOn: boolean,
  line: bigint,
  Art: bigint,
  stusdsWard: boolean,
): MakerCeilingState {
  if (autoOn) return "auto";
  if (line > ZERO) return ilk === STUSDS_ILK && stusdsWard ? "stusds" : "fixed";
  if (Art > ZERO) return "closed";
  return "dormant";
}
