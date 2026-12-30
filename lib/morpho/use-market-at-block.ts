// The figures of the Morpho market around one event, from the read
// hooks/useMorphoAtBlock.ts makes: its oracle price and borrow rate at the end
// of block N − 1 and of block N.

import type { MorphoContext } from "@/lib/shared/types/event-shape";
import type { MorphoMarketAtBlockResponse } from "@/lib/sources/chain/morpho-position";
import { blockTimeText } from "@/lib/morpho/oracle-age";
import { fmtMorphoAmount } from "@/lib/morpho/figure-format";
import { morphoLiqPrice } from "@/lib/morpho/flows-health";
import { numberText, orTiny } from "@/lib/utils/format";

export { fmtMorphoAmount };

export type MorphoAtBlock =
  | { status: "loading" }
  | { status: "miss" }
  | ({ status: "ok" } & MorphoMarketAtBlockResponse);

// ── figures ─────────────────────────────────────────────────────────────────

/** A part of a sum, at the precision of the sum it belongs to: two decimals
 *  when the total is 1 or more (so 127.80 + 0.14 = 127.94 reads as it adds),
 *  the amount's own precision below. */
export function fmtMorphoPart(n: number | string, total: number | string): string {
  const t = Math.abs(Number(total));
  const v = Number(n);
  if (Number.isFinite(t) && t >= 1 && Number.isFinite(v))
    return orTiny(v, numberText(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  return fmtMorphoAmount(n);
}

/** a − b on two decimal strings, exact to the longer one's decimals — the
 *  float difference (0.0022647 − 0.00163295 = 0.0006317500000000001) is
 *  rounded back to what the operands can carry. */
export function subDecimal(a: string, b: string): string {
  const places = (s: string) => (s.includes(".") ? s.split(".")[1].length : 0);
  const d = Math.min(18, Math.max(places(a), places(b)));
  const diff = (Number(a) - Number(b)).toFixed(d);
  return (diff.includes(".") ? diff.replace(/\.?0+$/, "") : diff) || "0";
}

/** "block 51,924,215 (Tue 29 Sep 01:33 UTC)" — the time where the read carried it. */
export function atBlockText(block: number, time?: number): string {
  return `block ${block.toLocaleString("en-US")}${time != null ? ` (${blockTimeText(time)})` : ""}`;
}

/** An oracle price in the loan token: two decimals, grouped. */
export function fmtMorphoPrice(p: number): string {
  if (p >= 1) return numberText(p, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return numberText(p, { maximumSignificantDigits: 4 });
}

export interface MorphoHealthMove {
  /** The price both sides are valued at: the market oracle at the end of the
   *  block before the event; on a liquidation, the price the liquidation call
   *  ran on (morphoLiquidationPrice). */
  price: number;
  /** The price in every digit, where the read holds them. */
  priceExact?: string;
  /** Set on a liquidation valued at the price its call ran on. */
  liquidationPrice?: boolean;
  /** On a liquidation: what that price makes of the seized amount. */
  gives?: MorphoPriceGives;
  priceBlock: number;
  /** That block's time (unix seconds), where the read carried it. */
  priceBlockTime?: number;
  lltv: number;
  collBefore: number;
  collAfter: number;
  debtBefore: number;
  debtAfter: number;
  /** Null where there is no debt on that side. */
  hfBefore: number | null;
  hfAfter: number | null;
  ltvBefore: number | null;
  ltvAfter: number | null;
  /** The collateral price, in the loan token, at which the position after the
   *  event would reach the liquidation line; null with no debt. */
  liqPriceAfter: number | null;
  liqPriceBefore: number | null;
}

/** The position's health either side of an event, from the row's own
 *  collateral and debt, both valued at the oracle price going into the block.
 *  One price for both sides, so the move is the event's alone. A liquidation
 *  is valued at the price its call ran on — an oracle update earlier in the
 *  same block moves it off the block-before read — so the before-value is the
 *  one that made the position liquidatable. */
export function morphoHealthMove(
  ctx: MorphoContext,
  read: MorphoAtBlock,
  eventBlock?: number,
): MorphoHealthMove | null {
  if (read.status !== "ok" || !(read.prev.price > 0)) return null;
  if (ctx.collateralAfter == null || ctx.debtAfter == null || ctx.debtBefore == null) return null;
  const collAfter = Number(ctx.collateralAfter);
  const collDelta =
    ctx.eventType === "supply_collateral" || ctx.eventType === "withdraw_collateral" || ctx.eventType === "liquidation"
      ? Number(ctx.assetsDelta)
      : 0;
  const collBefore = Number(subDecimal(ctx.collateralAfter, String(collDelta)));
  const debtBefore = Number(ctx.debtBefore);
  const debtAfter = Number(ctx.debtAfter);
  if (![collAfter, collBefore, debtBefore, debtAfter].every(Number.isFinite)) return null;
  const used = ctx.eventType === "liquidation" ? morphoLiquidationPrice(ctx, read, eventBlock) : null;
  const price = used && used.price > 0 ? used.price : read.prev.price;
  const priceExact = used && used.price > 0 ? used.exact : read.prev.priceExact;
  const priceBlock = used && used.price > 0 && used.block != null ? used.block : read.prev.block;
  const priceBlockTime = used && used.price > 0 && used.block != null ? used.time : read.prev.timestamp;
  const lltv = read.lltv;
  // A debt under a millionth of a token is dust: no meaningful factor.
  const hf = (c: number, d: number) => (d > 1e-6 ? (c * price * lltv) / d : null);
  const ltv = (c: number, d: number) => (d > 1e-6 && c > 0 ? d / (c * price) : null);
  const liq = (c: number, d: number) => (d > 1e-6 && c > 0 ? morphoLiqPrice(c, d, lltv) : null);
  return {
    price,
    priceExact,
    ...(used && used.price > 0 ? { liquidationPrice: true, gives: used.gives } : {}),
    priceBlock,
    priceBlockTime,
    lltv,
    collBefore,
    collAfter,
    debtBefore,
    debtAfter,
    hfBefore: hf(collBefore, debtBefore),
    hfAfter: hf(collAfter, debtAfter),
    ltvBefore: ltv(collBefore, debtBefore),
    ltvAfter: ltv(collAfter, debtAfter),
    liqPriceBefore: liq(collBefore, debtBefore),
    liqPriceAfter: liq(collAfter, debtAfter),
  };
}

/** What a liquidation's price makes of the seized amount, from the debt cleared
 *  and the market's incentive: it gives it ("seized"), or it does not, because
 *  the debt cleared counts bad debt that nothing was seized for ("written-off")
 *  or for a reason the reads do not show ("other"). Undefined where the
 *  incentive was not read and the index's price is the event's block's. */
export type MorphoPriceGives = "seized" | "written-off" | "other";

/** Whether a liquidation's price can be called the one its call ran on. */
export const isCallsPrice = (gives: MorphoPriceGives | undefined): gives is "seized" => gives === "seized";

/** The oracle price a liquidation ran on. Of the reads at the ends of blocks
 *  N − 1 and N, the one that reproduces seized = repaid × incentive ÷ price is
 *  the price the contract used; an oracle update later in block N moves the
 *  end-of-block read off it. Where neither does (a liquidation that also wrote
 *  off bad debt seizes all the collateral, so the relation does not hold) the
 *  end-of-block read stands, and where the read failed the index's figure does
 *  — settled the same way on the server (mig 378), at the block it names. */
export function morphoLiquidationPrice(
  ctx: MorphoContext,
  read: MorphoAtBlock,
  eventBlock: number | undefined,
): {
  price: number;
  exact?: string;
  block: number | undefined;
  time?: number;
  lif: number | null;
  gives?: MorphoPriceGives;
} | null {
  const seized = Math.abs(Number(ctx.assetsDelta));
  const repaid = Number(ctx.loanRepaid);
  // Bad debt is realized only where the call leaves no collateral.
  const givesAt = (price: number): MorphoPriceGives | undefined => {
    if (read.status !== "ok" || !(read.lif > 0) || !(seized > 0) || !(repaid > 0)) return undefined;
    const covered = (seized * price) / read.lif;
    if (Math.abs(covered / repaid - 1) < 0.002) return "seized";
    const emptied = ctx.collateralAfter != null && !(Number(ctx.collateralAfter) > 1e-9);
    return emptied && repaid - covered > repaid * 0.005 ? "written-off" : "other";
  };
  if (read.status === "ok" && seized > 0 && repaid > 0) {
    const implied = (repaid * read.lif) / seized;
    const off = (p: number) => Math.abs(p / implied - 1);
    const best = [read.prev, read.at].filter((r) => r.price > 0).sort((a, b) => off(a.price) - off(b.price))[0];
    if (best && off(best.price) < 0.002)
      return {
        price: best.price,
        exact: best.priceExact,
        block: best.block,
        time: best.timestamp,
        lif: read.lif,
        gives: "seized",
      };
    if (read.at.price > 0)
      return {
        price: read.at.price,
        exact: read.at.priceExact,
        block: read.at.block,
        time: read.at.timestamp,
        lif: read.lif,
        gives: givesAt(read.at.price),
      };
  }
  const stored = ctx.oraclePriceAtBlock?.loanPerCollateral;
  if (read.status === "loading") return null;
  const storedBlock = ctx.oraclePriceAtBlock?.block ?? eventBlock;
  return stored
    ? {
        price: stored,
        exact: ctx.oraclePriceAtBlock?.exact,
        block: storedBlock,
        time:
          read.status === "ok" && read.at.block === storedBlock
            ? read.at.timestamp
            : read.status === "ok" && read.prev.block === storedBlock
              ? read.prev.timestamp
              : undefined,
        lif: read.status === "ok" ? read.lif : null,
        // The index takes the block before only where that price gives it.
        gives:
          givesAt(stored) ??
          (storedBlock != null && eventBlock != null && storedBlock < eventBlock ? "seized" : undefined),
      }
    : null;
}
