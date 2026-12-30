// How a liquidation divides a Trove's collateral, on Liquity V2 and its forks:
// what it took, and the surplus it set aside for the owner to claim. Both come
// from the Liquidation log, whose figures are this Trove's only where the
// transaction liquidated no other or the server could split it (ui-jobs 1348).

import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { forkCollMoveExact, forkDebtMove } from "@/lib/shared/liquity-fork-ops";
import { decimalSub, formatUnitsExact, numberText, toPlainDecimal } from "@/lib/utils/format";

export const LIQUIDATION_SURPLUS_WORD = "Surplus";
/** The leg where the surplus was not read: it says no more than that the collateral left. */
export const LIQUIDATION_LEFT_WORDS = "Left the Trove";

/** A liquidation under this ratio leaves nothing. A branch's penalty is 5% or
 *  more (Constants.sol MIN_LIQUIDATION_PENALTY_SP), less a point for the
 *  block's price. */
const NOTHING_LEFT_UNDER = 1.04;

export interface TroveLiquidationSplit {
  /** "whole": nothing was left over. "unread": how much was is not known. */
  state: "whole" | "split" | "unread";
  /** What the liquidation took; all the collateral outside "split". */
  taken: number;
  takenExact: string;
  surplus: number;
  surplusExact: string;
}

/** `left`: the surplus the log states for this Trove, null where it states none.
 *  `ratio`: the collateral's value over the debt at the liquidation. */
export function troveLiquidationSplit(coll: string, left: string | null, ratio: number | null): TroveLiquidationSplit {
  const all = { taken: Number(coll), takenExact: coll, surplus: 0, surplusExact: "0" };
  if (left != null && Number(left) === 0) return { state: "whole", ...all };
  const taken = left == null ? null : decimalSub(coll, left);
  if (left != null && taken != null && !taken.startsWith("-"))
    return { state: "split", taken: Number(taken), takenExact: taken, surplus: Number(left), surplusExact: left };
  return { state: ratio != null && ratio < NOTHING_LEFT_UNDER ? "whole" : "unread", ...all };
}

const ratioOf = (coll: number, debt: number, price: number | null | undefined) =>
  price != null && price > 0 && coll > 0 && debt > 0 ? (coll * price) / debt : null;
const unsigned = (s: string) => s.replace(/^-/, "");

/** A Liquity V2 liquidation's; null on any other event. The server states the
 *  surplus to four places, so a split's `takenExact` is as near as that. */
export function liquityV2LiquidationSplit(ctx: LiquityContext): TroveLiquidationSplit | null {
  if (ctx.operation !== "liquidate") return null;
  const op = ctx.troveOperation;
  const raw = op?.raw?.collChangeFromOperation;
  const coll =
    raw != null && /^-?\d+$/.test(raw)
      ? unsigned(formatUnitsExact(raw, 18))
      : unsigned(numberText(op?.collChangeFromOperation ?? ctx.stateBefore?.coll ?? 0));
  const left = ctx.liquidation ? toPlainDecimal(ctx.liquidation.collSurplus) : ctx.batchSurplus === 0 ? "0" : null;
  const debt = Math.abs(op?.debtChangeFromOperation ?? ctx.stateBefore?.debt ?? 0);
  return troveLiquidationSplit(coll, left, ratioOf(Number(coll), debt, ctx.liquidation?.price ?? ctx.collateralPrice));
}

interface ForkLiquidationContext {
  eventType: string;
  collDelta: string;
  debtBefore: string;
  operation?: Parameters<typeof forkDebtMove>[0]["operation"] & { collFromRedist: string };
  liquidation?: { collSurplus: string };
  priceAtBlock?: { usd: number };
}

/** A fork's liquidation; null on any other event, and where the collateral's
 *  move is no plain decimal. */
export function forkLiquidationSplit(
  ctx: ForkLiquidationContext & Parameters<typeof forkDebtMove>[0],
): TroveLiquidationSplit | null {
  if (ctx.eventType !== "liquidate") return null;
  const moved = forkCollMoveExact(ctx);
  if (moved == null || moved === "") return null;
  const debt = Math.abs(forkDebtMove(ctx).value);
  return troveLiquidationSplit(
    unsigned(moved),
    ctx.liquidation?.collSurplus ?? null,
    ratioOf(Math.abs(Number(moved)), debt, ctx.priceAtBlock?.usd),
  );
}
