// MakerDAO's dollar figures and their receipts (ui-jobs 743): each amount at
// six decimals × its price as shown, the product to the cent, the figure the
// product (lib/shared/holder-usd-receipt.ts). The collateral at the OSM price
// the Spotter stores, named with its block; the debt at the Vat's $1 par. A
// missing price draws no figure. Pure, so scripts/test/makerdao-usd-receipt.test.mjs
// asserts it.

import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { holderUsdReceipt } from "@/lib/shared/holder-usd-receipt";
import { amountText, shownAmount, shownPrice } from "@/lib/shared/shown-usd";
import { MAKER_ADDRESSES } from "./asset-catalog";
import { MAKER_EVENT_NOTES, MAKER_VAULT_NOTES } from "./receipt-notes";
import { makerParNote, makerPriceNote, makerRowPriceNote, type MakerRowPrice } from "./price-notes";

const SPOTTER = { name: "Spotter", address: MAKER_ADDRESSES.SPOTTER };

/** A capped feed (LockStake): the governance cap and the oracle's price. */
export type MakerPriceCap = { capUsd: number; oracleUsd: number | null };

export interface MakerUsd {
  prov: Provenance;
  usd: number;
  /** `usd` before it was rounded to the cent. */
  exact: number;
}

/** The receipt under the words that say what it is. */
const worded = (words: ReceiptNote, { prov, usd, exact }: MakerUsd): MakerUsd => ({
  prov: { ...prov, words },
  usd,
  exact,
});

/** The capped feed's cap is the price: the oracle reads above it. */
const atCap = (cap: MakerPriceCap | null | undefined): boolean =>
  cap != null && cap.oracleUsd != null && cap.oracleUsd > cap.capUsd;

/** Collateral in dollars: ink × the OSM price. `inkSource` classes the ink
 *  row: "chain" for the eth_call read of Vat.urns, "api" for the replay of
 *  the vault's own rows. Null without a price. */
export function makerCollateralUsd(o: {
  what: string;
  symbol: string;
  ink: number;
  inkSource: "chain" | "api";
  /** The block the ink stands at, where the read names one. */
  inkBlock?: number | null;
  price: number | null | undefined;
  /** The block the price was read at; null where the read names none. */
  priceBlock: number | null | undefined;
  /** The capped feed at the price's block; named only where it binds. */
  cap?: MakerPriceCap | null;
  caveat?: string;
  /** What it says; an event's words where none are given. */
  words?: ReceiptNote;
}): MakerUsd | null {
  if (o.price == null || !(o.price > 0)) return null;
  const binds = atCap(o.cap);
  const amount = Math.abs(o.ink);
  const at = o.inkBlock != null ? ` at block ${o.inkBlock.toLocaleString("en-US")}` : "";
  const receipt = holderUsdReceipt({
    what: o.what,
    legs: [
      {
        token: o.symbol,
        amount,
        amountNote:
          o.inkSource === "chain"
            ? `Vat.urns(ilk, urn).ink, read by eth_call${at}`
            : `the vault's ink replayed from its own Vat rows${at}`,
        amountKind: o.inkSource === "chain" ? { kind: "chain", pclass: "state" } : undefined,
        price: o.price,
        priceNote: makerPriceNote(o.priceBlock, binds ? o.cap : null),
        priceContract: SPOTTER,
      },
    ],
    block: o.priceBlock ?? null,
    via: "the vault's ink × Maker's OSM price (Vat spot × Spotter par × mat)",
    caveat: o.caveat,
  });
  return worded(o.words ?? MAKER_EVENT_NOTES.heldUsd, receipt);
}

/** Debt in dollars: the debt token at the Vat's $1 par. */
export function makerDebtUsd(o: {
  what: string;
  symbol: string;
  debt: number;
  amountNote: string;
  /** What it says; an event's words where none are given. */
  words?: ReceiptNote;
}): MakerUsd {
  const receipt = holderUsdReceipt({
    what: o.what,
    legs: [
      {
        token: o.symbol,
        amount: Math.abs(o.debt),
        amountNote: o.amountNote,
        amountKind: { kind: "chain-derived", pclass: "state" },
        price: 1,
        priceNote: makerParNote(o.symbol),
        face: true,
      },
    ],
    via: "the debt × the Vat's $1 par",
  });
  return worded(o.words ?? MAKER_EVENT_NOTES.owedUsd, receipt);
}

/** A Lifetime flows row's collateral in dollars, at the price the replay
 *  took, both blocks named. */
export function makerFlowUsd(o: {
  what: string;
  symbol: string;
  amount: number;
  amountNote: string;
  price: number;
  from: MakerRowPrice;
}): MakerUsd | null {
  if (!(o.price > 0)) return null;
  const receipt = holderUsdReceipt({
    what: o.what,
    legs: [
      {
        token: o.symbol,
        amount: Math.abs(o.amount),
        amountNote: o.amountNote,
        price: o.price,
        priceNote: makerRowPriceNote(o.from),
        priceContract: SPOTTER,
      },
    ],
    // The price's block is on its row, beside the event's.
    blocksPerRow: true,
    via: "the vault's rows × Maker's OSM price as the Lifetime flows replay takes it",
  });
  return worded(MAKER_EVENT_NOTES.heldUsdOnChart, receipt);
}

/** A vault card's collateral in dollars: the chain read's ink and price at
 *  its block, or the listing's replayed ink at the ilk state's price, whose
 *  read names no block. The cap is named only where it binds. */
export function makerVaultCollateralUsd(v: {
  collateralSymbol: string;
  ink: number;
  source: "api" | "chain";
  atBlock?: number;
  priceUsd: number | null;
  priceCap?: { capUsd: number; oracleUsd: number | null } | null;
}): MakerUsd | null {
  const chain = v.source === "chain";
  return makerCollateralUsd({
    what: `The vault's ${v.collateralSymbol} collateral in USD`,
    symbol: v.collateralSymbol,
    ink: v.ink,
    inkSource: v.source,
    inkBlock: chain ? (v.atBlock ?? null) : null,
    price: v.priceUsd,
    priceBlock: chain ? (v.atBlock ?? null) : null,
    cap: v.priceCap ?? null,
    words: !chain
      ? MAKER_VAULT_NOTES.collateralUsdStored
      : atCap(v.priceCap)
        ? MAKER_VAULT_NOTES.collateralUsdCapped
        : MAKER_VAULT_NOTES.collateralUsd,
  });
}

/** A vault card's debt in dollars, at the Vat's par. `dripped`: the debt is at
 *  the rate Jug.drip would set at the read block (lib/makerdao/drip.ts). */
export const makerVaultDebtUsd = (symbol: string, debt: number, dripped = false): MakerUsd =>
  makerDebtUsd({
    what: `The vault's ${symbol} debt in USD`,
    symbol,
    debt,
    words: MAKER_VAULT_NOTES.debtUsd,
    amountNote: dripped
      ? "art × the rate Jug.drip would set at the block, the Debt figure"
      : "the vault's normalized debt × the ilk's rate accumulator, the Vat's own debt figure",
  });

/** A minimum ratio as shown: the Spotter's mat as a percentage at its own
 *  grain (145%, 172.5%). */
export const makerMatText = (mat: number): string => `${Number((mat * 100).toFixed(4))}%`;

/** The liquidation price from the inputs as shown: the debt and the ink at
 *  six decimals and the mat at its grain, so the result is their arithmetic
 *  (debt × mat ÷ ink). Null where the vault holds or owes nothing. */
export function makerLiquidationPrice(
  debt: number,
  mat: number,
  ink: number,
): { price: number; debt: string; mat: string; ink: string } | null {
  const d = shownAmount(debt);
  const k = shownAmount(ink);
  const m = Number((mat * 100).toFixed(4)) / 100;
  if (!(d > 0) || !(k > 0) || !(m > 0)) return null;
  return { price: shownPrice((d * m) / k), debt: amountText(d), mat: makerMatText(mat), ink: amountText(k) };
}

/** The ceilings a draw must also fit under (Vat.frob): the ilk's `line`
 *  against its total debt, and `Line` against `Vat.debt`. All in DAI. On a
 *  DssAutoLine ilk anyone can `exec`, which lifts `line` to
 *  `min(ilk debt + gap, maxLine)` once `ttl` seconds have passed since the
 *  last lift; one draw can take the higher of `line` and that lift. */
export interface MakerCeilings {
  line: number | null;
  /** The DssAutoLine's maximum; null on a fixed-line ilk. */
  maxLine?: number | null;
  /** The rest of the DssAutoLine entry and the block's time. Without it an
   *  autoline ilk's bound is `maxLine`. */
  autoline?: { gapDai: number; ttlSeconds: number; lastIncAt: number; at: number } | null;
  ilkDebt: number | null;
  systemLine: number | null;
  systemDebt: number | null;
}

/** Which bound sets the room: the minimum ratio, the ilk ceiling or the
 *  global ceiling. */
export type MakerRoomBound = "ratio" | "ilk" | "system";

/** The line one draw can reach on an autoline ilk: `line`, or the line one
 *  exec lifts it to where `ttl` has passed and that is higher. Without the
 *  gap and ttl, `maxLine`. */
export function makerAutolineReach(
  line: number,
  maxLine: number,
  ilkDebt: number,
  autoline?: { gapDai: number; ttlSeconds: number; lastIncAt: number; at: number } | null,
): { reach: number; lift: number | null; liftReady: boolean } {
  if (!autoline) return { reach: maxLine, lift: null, liftReady: true };
  const lift = Math.min(ilkDebt + autoline.gapDai, maxLine);
  const liftReady = autoline.at >= autoline.lastIncAt + autoline.ttlSeconds;
  return { reach: liftReady ? Math.max(line, lift) : line, lift, liftReady };
}

/** The line one draw can reach on an autoline ilk, and what sets it. */
export interface MakerReach {
  line: number;
  lift: number | null;
  liftReady: boolean;
  atMax: boolean;
  lifts: boolean;
  liftPending: boolean;
}

/** Room to borrow from the figures as shown (ui-jobs 895, 900): the least of
 *  the collateral's dollars (the shown product) ÷ the mat at its grain less
 *  the debt at six decimals, `line − ilk debt` (on an autoline ilk the line
 *  one draw can reach, `makerAutolineReach`) and `Line − Vat.debt`, never
 *  below 0. A ceiling not read leaves its bound out. On a tie the ratio names
 *  the bound. */
export function makerBorrowRoom(
  collateralUsd: number,
  mat: number,
  debt: number,
  ceilings?: MakerCeilings,
): {
  room: number;
  bound: MakerRoomBound;
  collateralUsd: number;
  mat: string;
  debt: string;
  /** Each bound's room as shown; a ceiling's only where it was read. */
  ratioRoom: number;
  ilkRoom: number | null;
  systemRoom: number | null;
  /** The ilk's line is run by the DssAutoLine. */
  autoline: boolean;
  /** On an autoline ilk: the line one draw can reach, the line one exec
   *  lifts to (null without the gap), whether `ttl` has passed, whether the
   *  reach is `maxLine`, whether a lift applies now (`lifts`, the reach above
   *  `line`) and whether one waits on `ttl` (`liftPending`). */
  reach: MakerReach | null;
  /** What a lift adds to `Line` (exec files `Line − line + lineNew`); 0
   *  where no lift applies. */
  systemLift: number;
} | null {
  const m = Number((mat * 100).toFixed(4)) / 100;
  if (!(m > 0)) return null;
  const d = shownAmount(debt);
  const left = (cap: number | null | undefined, used: number | null | undefined): number | null =>
    cap != null && used != null ? shownAmount(Math.max(0, cap - used)) : null;
  const ratioRoom = shownAmount(Math.max(0, collateralUsd / m - d));
  const maxLine = ceilings?.maxLine;
  const autoline = maxLine != null && maxLine > 0;
  let reach: MakerReach | null = null;
  if (autoline && ceilings?.line != null && ceilings.ilkDebt != null) {
    const line = ceilings.line;
    const r = makerAutolineReach(line, maxLine, ceilings.ilkDebt, ceilings.autoline);
    reach = {
      line: r.reach,
      lift: r.lift,
      liftReady: r.liftReady,
      // At maxLine exactly: a line governance left above a lowered maxLine is
      // the ceiling as it stands, which is what the receipt says too.
      atMax: r.reach === maxLine,
      lifts: r.lift != null && r.reach > line,
      liftPending: r.lift != null && !r.liftReady && r.lift > line,
    };
  }
  // A lift raises the global ceiling by as much as it raises the ilk's.
  const systemLift = reach?.lifts && ceilings?.line != null ? reach.line - ceilings.line : 0;
  const ilkRoom = left(reach ? reach.line : ceilings?.line, ceilings?.ilkDebt);
  const systemRoom = left(ceilings?.systemLine != null ? ceilings.systemLine + systemLift : null, ceilings?.systemDebt);
  let room = ratioRoom;
  let bound: MakerRoomBound = "ratio";
  if (ilkRoom != null && ilkRoom < room) [room, bound] = [ilkRoom, "ilk"];
  if (systemRoom != null && systemRoom < room) [room, bound] = [systemRoom, "system"];
  return {
    room,
    bound,
    collateralUsd,
    mat: makerMatText(mat),
    debt: amountText(d),
    ratioRoom,
    ilkRoom,
    systemRoom,
    autoline,
    reach,
    systemLift,
  };
}

/** The ceiling that sets the room, as the Room to borrow row's second line;
 *  none where the ratio does. A line of 0 with debt owed is the system page's
 *  Closed. */
export function makerCeilingSub(
  room: {
    bound: MakerRoomBound;
    room: number;
    autoline: boolean;
    reach?: Pick<MakerReach, "atMax" | "lifts" | "liftPending"> | null;
  },
  ilk: string,
  lineDai: number | null | undefined,
): string | undefined {
  if (room.bound === "ratio") return undefined;
  if (room.bound === "ilk" && !room.autoline && lineDai === 0) return `the ${ilk} ceiling is closed`;
  const max = room.room > 0 ? `up to the ${ilk} autoline maximum` : `the ${ilk} autoline maximum is reached`;
  if (room.bound === "ilk" && room.autoline) {
    // Without the gap read, the bound is maxLine.
    if (!room.reach || room.reach.atMax) return max;
    if (room.reach.lifts) return `up to the ${ilk} ceiling after one autoline lift`;
    if (room.room <= 0 && room.reach.liftPending) return `the ${ilk} ceiling is full until the next autoline lift`;
  }
  const name = room.bound === "ilk" ? `the ${ilk} ceiling` : "the global ceiling";
  return room.room > 0 ? `up to ${name}` : `${name} is full`;
}
