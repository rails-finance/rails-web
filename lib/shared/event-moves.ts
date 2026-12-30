// The amounts an event moved, for the files and the pictures that list them: the
// CSV's Token Flows, the share picture and an export's Amounts.
//
// A sign is the wallet's, or the position's where the protocol counts from there.
// An amount that a liquidation or a redemption took from the holder, and the debt
// it cleared, are neither received nor paid, so they carry no sign and say what
// happened: "2 WETH seized", "3,000 USDC of debt cleared" (ui-jobs 1257). The
// event's kind decides it, whatever sign the flow carries.

import type { AssetFlow, BaseActivityEvent } from "@/lib/shared/types/event-shape";
import {
  isAaveV3Event,
  isAsymmetryEvent,
  isBasedollarEvent,
  isEbisuEvent,
  isLiquityEvent,
  isLiquityV1Event,
} from "@/lib/shared/types/event-shape";
import {
  forkLiquidationSplit,
  liquityV2LiquidationSplit,
  type TroveLiquidationSplit,
} from "@/lib/shared/trove-liquidation";
import { unreadToken } from "@/lib/shared/decimals-unread";
import { liquidationSplit } from "@/lib/liquity-v1/event-figures";
import { convertedTakenOf } from "@/lib/llamalend/event-figures";
import { formatUnitsExact, shiftDecimal } from "@/lib/utils/format";

/** What a liquidation or a redemption did with an amount, after its symbol. */
export const TAKEN_WORDS = {
  seized: "seized",
  redeemed: "redeemed",
  cleared: "of debt cleared",
  writtenOff: "of debt written off",
  settled: "taken in settlement",
  byLender: "taken by the lender",
  surplus: "set aside for the owner",
  left: "left the position",
} as const;

export interface EventMove {
  symbol: string;
  /** Unsigned: every digit of the flow's integer, or those the event's row states. */
  amount: number | string;
  /** The token's decimals did not load, so there is no amount to state. */
  unread: boolean;
  valueUsd?: number;
  /** Present on an amount the wallet, or the position, received or paid. */
  sign?: "+" | "-";
  /** Present on an amount taken or cleared, in place of the sign. */
  as?: string;
}

type Taken = { collateral: string; debt: string };
const LIQUIDATED: Taken = { collateral: TAKEN_WORDS.seized, debt: TAKEN_WORDS.cleared };
const REDEEMED: Taken = { collateral: TAKEN_WORDS.redeemed, debt: TAKEN_WORDS.cleared };

/** The words for an event that took from its holder, and its debt token's symbol;
 *  null for every event the holder made. A liquidator's row is the holder's act:
 *  it paid the debt and received the collateral. */
function takenBy(e: BaseActivityEvent): { words: Taken; debt: string | null | undefined } | null {
  const c = e.context;
  switch (c?.protocol) {
    case "aave-v3":
      if (c.data.eventType === "bad_debt_written_off")
        return { words: { ...LIQUIDATED, debt: TAKEN_WORDS.writtenOff }, debt: c.data.reserveSymbol };
      return c.data.eventType === "liquidation" ? { words: LIQUIDATED, debt: c.data.reserveSymbol } : null;
    case "spark":
    case "aave-v4":
      return c.data.eventType === "liquidation" ? { words: LIQUIDATED, debt: c.data.reserveSymbol } : null;
    case "compound":
      if (c.data.eventType === "absorb_debt") return { words: LIQUIDATED, debt: c.data.assetSymbol };
      return c.data.eventType === "absorb_collateral" ? { words: LIQUIDATED, debt: null } : null;
    case "compound-v2":
      if (c.data.eventType === "seize_out" || c.data.eventType === "seize_burn")
        return { words: LIQUIDATED, debt: null };
      return c.data.eventType === "liquidation" ? { words: LIQUIDATED, debt: c.data.marketSymbol } : null;
    case "moonwell":
      return c.data.eventType === "liquidation" ? { words: LIQUIDATED, debt: c.data.marketSymbol } : null;
    case "fluid":
      return c.data.eventType === "liquidated" || c.data.eventType === "absorbed"
        ? { words: LIQUIDATED, debt: Number(c.data.colDelta) ? c.data.borrowSymbol : e.flows[0]?.tokenSymbol }
        : null;
    case "morpho":
      return c.data.eventType === "liquidation" ? { words: LIQUIDATED, debt: c.data.loanSymbol } : null;
    case "makerdao":
      if (c.data.eventType !== "grab") return null;
      return { words: LIQUIDATED, debt: e.flows.find((f) => f.tokenSymbol !== c.data.collateralSymbol)?.tokenSymbol };
    case "fx":
      return c.data.eventType === "liquidation" ? { words: LIQUIDATED, debt: "fxUSD" } : null;
    case "lido-lend":
      if (c.data.src === "liquidation") return { words: LIQUIDATED, debt: null };
      return c.data.src === "settle" && c.data.role !== "lender"
        ? { words: { ...LIQUIDATED, collateral: TAKEN_WORDS.settled }, debt: null }
        : null;
    // The loan's holder liquidating it, and a liquidator, act for themselves.
    case "llamalend":
      return c.data.eventType === "liquidation" && (c.data.role ?? "borrower") === "borrower" && !c.data.selfLiquidation
        ? { words: LIQUIDATED, debt: c.data.borrowedSymbol }
        : null;
    // The lender's claim of a defaulted loan's collateral, where the lender is not the wallet viewed.
    case "pwn":
      return c.data.eventType === "claimed" && c.data.defaulted && c.data.viewerRole !== "lender"
        ? { words: { ...LIQUIDATED, collateral: TAKEN_WORDS.byLender }, debt: null }
        : null;
    case "liquity-v1":
      if (c.data.eventType === "liquidation") return { words: LIQUIDATED, debt: "LUSD" };
      return c.data.eventType === "redemption" ? { words: REDEEMED, debt: "LUSD" } : null;
    case "liquity-v2-troves":
      if (c.data.eventType === "liquidation") return { words: LIQUIDATED, debt: "BOLD" };
      return c.data.eventType === "redemption" ? { words: REDEEMED, debt: "BOLD" } : null;
    case "ebisu":
    case "asymmetry":
    case "basedollar": {
      const words = { liquidate: LIQUIDATED, redeemCollateral: REDEEMED }[e.actionType];
      return words
        ? { words, debt: e.flows.find((f) => f.tokenSymbol !== c.data.collateralSymbol)?.tokenSymbol }
        : null;
    }
    default:
      return null;
  }
}

/** The families whose liquidation lists the debt before the collateral. */
const DEBT_FIRST = new Set(["compound-v2", "moonwell"]);

/** The amount from the flow's integer, every digit kept. */
const ofFlow = (f: AssetFlow): EventMove => ({
  symbol: f.tokenSymbol,
  amount: /^-?\d+$/.test(f.amount) ? formatUnitsExact(f.amount, f.tokenDecimals) : f.amountFormatted,
  unread: f.decimalsUnread === true,
  ...(f.valueUsd != null ? { valueUsd: f.valueUsd } : {}),
});

/** The amounts of a taking from the event's fields, where its row carries no
 *  flows (Liquity V1, and a liquidated borrower's on LlamaLend, Dolomite and
 *  Polaris) or its fields hold more digits (Aave V3). */
function statedMoves(e: BaseActivityEvent): EventMove[] {
  const move = (symbol: string, amount: string | undefined, as: string, token = symbol): EventMove[] => {
    const digits = amount?.replace(/^-/, "");
    return digits && Number(digits) !== 0
      ? [{ symbol, amount: digits, unread: unreadToken(e, token) != null, as }]
      : [];
  };
  if (isAaveV3Event(e) && e.context.data.eventType === "liquidation") {
    const d = e.context.data;
    return [
      ...(d.collateralSymbol
        ? move(d.collateralSymbol, d.liquidatedCollateralAmount, TAKEN_WORDS.seized, d.collateralAsset)
        : []),
      ...(d.reserveSymbol ? move(d.reserveSymbol, d.debtToCover, TAKEN_WORDS.cleared, d.reserve) : []),
    ];
  }
  const c = e.context;
  if (c?.protocol === "llamalend" && !e.flows?.length) {
    const words = takenBy(e)?.words;
    const { collateralSymbol: coll, borrowedSymbol: debt, collateralDelta, convertedTaken, debtDelta } = c.data;
    return words
      ? [
          ...move(coll, collateralDelta, words.collateral),
          // What the AMM had converted is taken with the collateral, dust as nothing.
          ...(convertedTakenOf(c.data) > 0 ? move(debt, convertedTaken, words.collateral) : []),
          ...move(debt, debtDelta, words.debt),
        ]
      : [];
  }
  if (c?.protocol === "dolomite" && !e.flows?.length) {
    const { eventType, marketSymbol, marketToken, weiDelta } = c.data;
    const as = { liquidation: TAKEN_WORDS.cleared, seize_out: TAKEN_WORDS.seized, vaporize: TAKEN_WORDS.writtenOff }[
      eventType as string
    ];
    return as ? move(marketSymbol, weiDelta, as, marketToken) : [];
  }
  if (c?.protocol === "polaris" && c.data.eventType === "liquidate" && !e.flows?.length) {
    const { stableSymbol, collLiquidated, raw } = c.data;
    // The pool's part of the debt and the part passed to other positions.
    const debt = BigInt(raw?.debtLiquidated ?? 0) + BigInt(raw?.debtRedistributed ?? 0);
    return [
      ...move("pETH", collLiquidated, TAKEN_WORDS.seized),
      ...move(stableSymbol, shiftDecimal(debt.toString(), 18), TAKEN_WORDS.cleared),
    ];
  }
  if (isLiquityV1Event(e)) {
    const words = takenBy(e)?.words;
    const d = e.context.data;
    if (!words) return [];
    // A liquidation's ETH divides between what it took and what stayed the owner's.
    const liq = liquidationSplit(d);
    return [
      ...(liq
        ? [
            ...move("ETH", liq.takenExact, liq.state === "unread" ? TAKEN_WORDS.left : words.collateral),
            ...move("ETH", liq.surplusExact, TAKEN_WORDS.surplus),
          ]
        : move("ETH", d.collDelta, words.collateral)),
      ...move("LUSD", d.debtDelta, words.debt),
    ];
  }
  return [];
}

/** How a Liquity V2 or fork liquidation divides the Trove's collateral. */
function troveSplit(e: BaseActivityEvent): TroveLiquidationSplit | null {
  if (isLiquityEvent(e)) return liquityV2LiquidationSplit(e.context.data);
  return isEbisuEvent(e) || isAsymmetryEvent(e) || isBasedollarEvent(e) ? forkLiquidationSplit(e.context.data) : null;
}

/** What an event moved, in the order its row lists it. */
export function eventMoves(e: BaseActivityEvent): EventMove[] {
  const stated = statedMoves(e);
  if (stated.length > 0) return stated;
  const flows = e.flows ?? [];
  const taken = takenBy(e);
  if (!taken) return flows.map((f) => ({ ...ofFlow(f), sign: f.direction === "in" ? "+" : "-" }));
  // Two amounts can be in one token, so a pair goes by its place.
  const debtAt = DEBT_FIRST.has(e.context?.protocol ?? "") ? 0 : 1;
  const liq = troveSplit(e);
  return flows.flatMap((f, i) => {
    const debt = flows.length === 2 ? i === debtAt : f.tokenSymbol === taken.debt;
    const move = { ...ofFlow(f), as: debt ? taken.words.debt : taken.words.collateral };
    if (debt || !liq || liq.state === "whole") return [move];
    if (liq.state === "unread") return [{ ...move, as: TAKEN_WORDS.left }];
    const part = (n: number) => (f.valueUsd != null ? { valueUsd: (f.valueUsd * n) / (liq.taken + liq.surplus) } : {});
    return [
      { ...move, amount: liq.takenExact, ...part(liq.taken) },
      { ...move, amount: liq.surplusExact, ...part(liq.surplus), as: TAKEN_WORDS.surplus },
    ];
  });
}
