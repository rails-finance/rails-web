// How a MakerDAO ilk's ceiling behaves (the system page's Ceiling column, the
// ilk page's subtitle). Pure: no imports (scripts/test/makerdao-ilk-page.test.mjs).
//
//   auto    — the DssAutoLine maintains `line`, up to its cap `maxLine`.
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
 *  "line")`, so it can set the line only while it is a ward of the Vat; its
 *  public `ilk` names which. */
export const STUSDS_ADDRESS = "0x99CD4Ec3f88A45940936F469E4bB72A2A701EEB9";

const ZERO = BigInt(0);

/** What the chain says of stUSDS: whether it is a Vat ward
 *  (`Vat.wards(STUSDS_ADDRESS) == 1`), and the ilk it sets (`StUsds.ilk()`,
 *  null where unread). */
export interface StusdsRead {
  ward: boolean;
  ilk: string | null;
}

/** The state from the ilk's autoline entry, `line`, `Art` and the stUSDS
 *  read. stUSDS's ilk takes its state only while stUSDS is a ward, names
 *  this ilk, no autoline runs and a line stands. */
export function ceilingStateOf(
  ilk: string,
  autoOn: boolean,
  line: bigint,
  Art: bigint,
  stusds: StusdsRead,
): MakerCeilingState {
  if (autoOn) return "auto";
  if (line > ZERO) return ilk === STUSDS_ILK && stusds.ward && stusds.ilk === ilk ? "stusds" : "fixed";
  if (Art > ZERO) return "closed";
  return "dormant";
}

/** What an ilk can still draw, in DAI, from its room (`line − Art × rate`)
 *  and the Vat's (`Line − Vat.debt`), both rad: the lesser, never below 0
 *  (ui-jobs 900; the ilk page reads the same clamp). */
export function drawableRad(ilkRoom: bigint, globalRoom: bigint): number {
  const room = ilkRoom < globalRoom ? ilkRoom : globalRoom;
  return room > BigInt(0) ? Number(room / BigInt(10) ** BigInt(27)) / 1e18 : 0;
}
