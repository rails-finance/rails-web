// Liquity V1 per-event figures shared by the card's header, its opened grid,
// its explanation and the lifetime flows — one place for the arithmetic, so the
// four agree to the figure.
//
// Display: a before and an after are formatted from the captured decimal
// strings at fixed places (ETH 4, LUSD 2; three significant digits under 0.01), so the before on one card equals the
// after on the card below it. The float `after − change` the shared grid used
// to draw (90,650.00000000001) never reaches a V1 card.
//
// A full redemption (the Trove's debt goes to zero): the redeemer's LUSD
// cancels the debt less the 200 LUSD reserve, and takes ETH worth that at the
// PriceFeed price (TroveManager._redeemCollateralFromTrove); the GasPool burns
// the reserve, and the rest of the ETH moves to the CollSurplusPool for the
// owner (_redeemCloseTrove). The ETH taken is the ETH lot before the redemption
// fee: redeemCollateral sends the fee to LQTY staking and the rest to the
// redeemer, over the whole transaction.

import type { LiquityV1Context } from "@/lib/shared/types/event-shape";
import type { LiquityV1EventRead } from "@/lib/sources/chain/liquity-v1-event";
import { LIQUIDATION_LEFT_WORDS, LIQUIDATION_SURPLUS_WORD } from "@/lib/shared/trove-liquidation";
import {
  decimalDiv,
  decimalSub,
  exactAbs,
  formatExact,
  formatUnitsExact,
  formatUsdValue,
  numberText,
  orTiny,
} from "@/lib/utils/format";

/** LUSD_GAS_COMPENSATION: the reserve every Trove's debt carries. */
export const LIQUITY_V1_RESERVE = 200;
/** The liquidator's share of a liquidated Trove's ETH: 1 ÷ PERCENT_DIVISOR (200). */
export const LIQUITY_V1_COLL_COMPENSATION = 0.005;
/** The least debt a Trove may hold: MIN_NET_DEBT (1,800 LUSD) plus the reserve. */
export const LIQUITY_V1_MIN_DEBT = 2000;
/** What a liquidation does to each side, as the timeline row and the lifetime
 *  flows both name it. One place, so the two change together. */
export const LIQUIDATION_COLL_VERB = "Seized";
export const LIQUIDATION_DEBT_VERB = "Cleared";
export { LIQUIDATION_SURPLUS_WORD };
/** A figure below this reads as zero. */
const EPS = 1e-9;

const num = (s?: string | null): number => {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};

export const fmtEth = (n: number): string => orTiny(n, numberText(n, { maximumFractionDigits: 4 }));
export const fmtLusd = (n: number): string =>
  orTiny(n, numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const fmtUsd = (n: number): string => formatUsdValue(n);
/** "+" on a gain and on zero, "−" on a loss; "< $0.01" takes no "+". */
export const fmtUsdSigned = (n: number): string => {
  const size = fmtUsd(Math.abs(n));
  return `${n < 0 ? "−" : size.startsWith("<") ? "" : "+"}${size}`;
};
export const fmtPct = (ratio: number, dp = 2): string =>
  `${numberText(ratio * 100, { minimumFractionDigits: dp, maximumFractionDigits: dp })}%`;

export interface LiquityV1Sides {
  collBefore: number;
  collAfter: number;
  debtBefore: number;
  debtAfter: number;
  collDelta: number;
  debtDelta: number;
}

export function sidesOf(ctx: LiquityV1Context): LiquityV1Sides {
  return {
    collBefore: num(ctx.collBefore),
    collAfter: num(ctx.collAfter),
    debtBefore: num(ctx.debtBefore),
    debtAfter: num(ctx.debtAfter),
    collDelta: num(ctx.collDelta),
    debtDelta: num(ctx.debtDelta),
  };
}

/** Collateral ratio (coll × price ÷ debt); null with no debt or no price. */
export const ratioOf = (coll: number, debt: number, price: number | null | undefined): number | null =>
  price != null && price > 0 && debt > EPS ? (coll * price) / debt : null;

export interface LiquityV1RedemptionSplit {
  /** The redemption closed the Trove. */
  full: boolean;
  /** LUSD the redeemer paid in: the debt cancelled less the reserve on a full
   *  redemption. */
  lusdRedeemed: number;
  /** ETH taken from the Trove: the redemption's ETH lot, before the redemption fee comes out of it. */
  ethToRedeemer: number;
  /** ETH left to the owner in the CollSurplusPool (full redemption only). */
  ethSurplus: number;
  /** `ethSurplus` as a decimal string: the CollSurplusPool's credit once its read lands, the collateral taken less
   *  `ethToRedeemerExact` before; either way the two add up to the collateral to the digit. Null where either has
   *  no decimal string. */
  ethSurplusExact: string | null;
  /** Where a full redemption's ETH taken comes from: "surplus", the collateral less the CollSurplusPool's credit;
   *  "price", the LUSD redeemed over the price at the end of the block. "row" on a partial redemption. */
  ethFrom: "surplus" | "price" | "row";
  /** The reserve the GasPool burned (full redemption only). */
  reserveBurned: number;
  price: number;
  /** `lusdRedeemed` as a decimal string, from the row's debt change. */
  lusdRedeemedExact: string | null;
  /** `ethToRedeemer` as a decimal string: the row's collateral change; on a full redemption the collateral less
   *  the CollSurplusPool's credit once its read lands, and before it the LUSD redeemed over the price, divided on
   *  the strings to 18 decimals and floored as the contract floors it. Null where the LUSD has no decimal string. */
  ethToRedeemerExact: string | null;
}

/** A liquidation under this ratio leaves nothing. The 110% cap less a point: the
 *  row's price is the block's last, and its debt and collateral can miss a
 *  redistribution the contract counted. */
export const NOTHING_LEFT_UNDER = 1.09;

/** What a liquidation took of the Trove's ETH, and what it set aside for the
 *  owner. Recovery Mode liquidates a Trove above 110% for collateral worth 110%
 *  of its debt (TroveManager._getCappedOffsetVals); the CollSurplusPool holds
 *  the rest. */
export interface LiquityV1LiquidationSplit {
  /** "whole": it took everything. "split": part was set aside. "unread": how
   *  much was set aside was not read, and `taken` is all that left the Trove. */
  state: "whole" | "split" | "unread";
  /** `taken`'s name: "Seized", or "Left the Trove" while unread. */
  label: string;
  taken: number;
  takenExact: string;
  /** Zero unless "split". */
  surplus: number;
  surplusExact: string;
  /** Where a split's surplus is read: the CollSurplusPool's credit, or this
   *  Trove's share of the transaction's receipt. */
  from: "pool" | "receipt" | null;
}

/** A decimal string's magnitude: its sign dropped. */
const magnitude = (s?: string | null): string => (s ?? "").trim().replace(/^[-+\u2212]/, "");

/** The debt a close or a full redemption cancelled less the 200 LUSD reserve, as a decimal string from the
 *  row's debt change: what a close repaid from the owner's wallet, and what a full redemption's redeemer paid.
 *  Null where the change is no plain decimal. */
export function lessReserveExact(ctx: LiquityV1Context): string | null {
  const d = decimalSub(magnitude(ctx.debtDelta), String(LIQUITY_V1_RESERVE));
  return d == null ? null : d.startsWith("-") ? "0" : d;
}

/** The receipt read's figures an open or a draw divides its debt by (lib/sources/chain/liquity-v1-event.ts). */
export interface LiquityV1DrawRead {
  lusdMintedToOwner: string;
  borrowingFee: string | null;
}

/** What an open or a draw added to the debt, as decimal strings. */
export interface LiquityV1Draw {
  /** The LUSD the owner received. */
  received: string;
  /** The borrowing fee; "0" where the transaction logged none (Recovery Mode). */
  fee: string;
  /** Where the two come from: "read", the receipt's Transfer to the owner and its LUSDBorrowingFeePaid; "row",
   *  the row's debt added less its fee and, on an open, the reserve. */
  from: "read" | "row";
}

/** An open's or a draw's LUSD received and borrowing fee: the receipt read's once it lands, where the LUSD minted,
 *  the fee and, on an open, the reserve add up to the row's debt added; the row's otherwise. The read sums the
 *  transaction's mints to the owner, so where one transaction holds two draws for the wallet, each row keys on
 *  the row's figure.
 *  Head, sheet, explanation and notes take the received from here, so the card states one figure under that label.
 *  Null on any other event, or where neither source states the received. */
export function drawOf(ctx: LiquityV1Context, read?: LiquityV1DrawRead | null): LiquityV1Draw | null {
  const isOpen = ctx.eventType === "openTrove";
  if (!(isOpen || ctx.eventType === "adjustTrove") || !(num(ctx.debtDelta) > EPS)) return null;
  if (read != null && num(read.lusdMintedToOwner) > EPS) {
    const fee = read.borrowingFee ?? "0";
    const lessReceived = decimalSub(ctx.debtDelta, read.lusdMintedToOwner);
    const lessFee = lessReceived == null ? null : decimalSub(lessReceived, fee);
    const rest = lessFee == null ? null : decimalSub(lessFee, isOpen ? String(LIQUITY_V1_RESERVE) : "0");
    // Every figure is whole wei carried as its decimal string: the parts add up to the debt added to the digit.
    if (rest === "0") return { received: read.lusdMintedToOwner, fee, from: "read" };
  }
  if (ctx.lusdReceived == null || ctx.borrowingFee == null) return null;
  return { received: ctx.lusdReceived, fee: ctx.borrowingFee, from: "row" };
}

/** A full redemption's surplus as its receipt keys it: `ethSurplusExact`, the CollSurplusPool read's credit once it
 *  lands. The head, the notes and the sheet key on this. */
export function surplusValue(split: LiquityV1RedemptionSplit): string {
  return exactAbs(split.ethSurplusExact, split.ethSurplus);
}

/** How a liquidation's collateral divides; null on any other event. The surplus
 *  is a logged figure alone: `credit`, the CollSurplusPool's credit to the owner
 *  in wei ("0" where the read found none, null where it was not read), else the
 *  receipt's, which the row can carry. A receipt that states the transaction's
 *  totals settles it only where they are zero. With neither, a ratio under
 *  `NOTHING_LEFT_UNDER` says that nothing was left. */
export function liquidationSplit(
  ctx: LiquityV1Context,
  credit?: string | null,
  read: Pick<LiquityV1EventRead, "liquidation" | "priceUsd"> | null | undefined = ctx.eventRead,
): LiquityV1LiquidationSplit | null {
  if (ctx.eventType !== "liquidation") return null;
  const s = sidesOf(ctx);
  const all = {
    label: LIQUIDATION_COLL_VERB,
    taken: Math.abs(s.collDelta),
    takenExact: magnitude(ctx.collDelta),
    surplus: 0,
    surplusExact: "0",
    from: null,
  };
  const route = read?.liquidation;
  const left =
    credit && /^\d+$/.test(credit)
      ? { exact: formatUnitsExact(credit, 18), from: "pool" as const }
      : route && (route.share === "trove" || Number(route.surplusEth) === 0)
        ? { exact: route.surplusEth, from: "receipt" as const }
        : null;
  if (left && Number(left.exact) === 0) return { state: "whole", ...all };
  const taken = left && decimalSub(all.takenExact, left.exact);
  if (left && taken && !taken.startsWith("-"))
    return {
      state: "split",
      ...all,
      taken: Number(taken),
      takenExact: taken,
      surplus: Number(left.exact),
      surplusExact: left.exact,
      from: left.from,
    };
  const ratio = ratioOf(s.collBefore, s.debtBefore, ctx.priceAtBlock?.usd ?? read?.priceUsd);
  return ratio != null && ratio < NOTHING_LEFT_UNDER
    ? { state: "whole", ...all }
    : { state: "unread", ...all, label: LIQUIDATION_LEFT_WORDS };
}

/** How a redemption's collateral and debt divide; null when the row carries
 *  no price or is not a redemption. `surplusRaw`, the CollSurplusPool's credit
 *  in wei once the card's read lands, sets a full redemption's surplus, and the
 *  ETH taken is the collateral less it: the in-transaction price the contract
 *  divided by can differ from the block-end price the row carries. */
export function redemptionSplit(ctx: LiquityV1Context, surplusRaw?: string | null): LiquityV1RedemptionSplit | null {
  if (ctx.eventType !== "redemption") return null;
  const price = ctx.priceAtBlock?.usd;
  if (price == null || !(price > 0)) return null;
  const s = sidesOf(ctx);
  const collTaken = Math.abs(Math.min(s.collDelta, 0));
  const debtCancelled = Math.abs(Math.min(s.debtDelta, 0));
  const full = s.debtAfter <= EPS;
  const collTakenExact = s.collDelta < 0 ? magnitude(ctx.collDelta) : "0";
  if (!full) {
    return {
      full,
      lusdRedeemed: debtCancelled,
      ethToRedeemer: collTaken,
      ethSurplus: 0,
      ethSurplusExact: "0",
      ethFrom: "row",
      reserveBurned: 0,
      price,
      lusdRedeemedExact: s.debtDelta < 0 ? magnitude(ctx.debtDelta) : "0",
      ethToRedeemerExact: collTakenExact,
    };
  }
  const lusdRedeemed = Math.max(0, debtCancelled - LIQUITY_V1_RESERVE);
  const lusdRedeemedExact = s.debtDelta < 0 ? lessReserveExact(ctx) : "0";
  const credited = surplusRaw && /^\d+$/.test(surplusRaw) ? formatUnitsExact(surplusRaw, 18) : null;
  const takenFromRead = credited == null ? null : decimalSub(collTakenExact, credited);
  if (credited != null && takenFromRead != null && !takenFromRead.startsWith("-")) {
    // Both are whole wei as decimal strings: the two add up to the collateral taken to the digit.
    return {
      full,
      lusdRedeemed,
      ethToRedeemer: Number(takenFromRead),
      ethSurplus: Number(credited),
      ethSurplusExact: credited,
      ethFrom: "surplus",
      reserveBurned: LIQUITY_V1_RESERVE,
      price,
      lusdRedeemedExact,
      ethToRedeemerExact: takenFromRead,
    };
  }
  // The ETH lot as the contract takes it: LUSD × 10^18 ÷ price, floored to the wei, over the price the receipt
  // prints (formatExact's digits). The float quotient stands only where the LUSD has no decimal string.
  const quotient =
    lusdRedeemedExact == null ? null : decimalDiv(lusdRedeemedExact, formatExact(price).replace(/,/g, ""), 18);
  const left = quotient == null ? null : decimalSub(collTakenExact, quotient);
  const capped = left != null && (left === "0" || left.startsWith("-"));
  const ethToRedeemerExact = quotient == null ? null : capped ? collTakenExact : quotient;
  const ethToRedeemer =
    ethToRedeemerExact != null ? Number(ethToRedeemerExact) : Math.min(collTaken, lusdRedeemed / price);
  const ethSurplusExact = ethToRedeemerExact == null ? null : decimalSub(collTakenExact, ethToRedeemerExact);
  return {
    full,
    lusdRedeemed,
    ethToRedeemer,
    ethSurplus: ethSurplusExact != null ? Number(ethSurplusExact) : Math.max(0, collTaken - ethToRedeemer),
    ethSurplusExact,
    ethFrom: "price",
    reserveBurned: LIQUITY_V1_RESERVE,
    price,
    lusdRedeemedExact,
    ethToRedeemerExact: ethToRedeemerExact ?? (ethToRedeemer === collTaken ? collTakenExact : null),
  };
}

/** The adjust kinds a V1 adjustment can combine; the learn-more modal and the
 *  copy pick from them. */
export type LiquityV1AdjustKind = "add" | "withdraw" | "borrow" | "repay";

export function adjustKinds(ctx: LiquityV1Context): LiquityV1AdjustKind[] {
  const s = sidesOf(ctx);
  const out: LiquityV1AdjustKind[] = [];
  if (s.collDelta > EPS) out.push("add");
  if (s.collDelta < -EPS) out.push("withdraw");
  if (s.debtDelta > EPS) out.push("borrow");
  if (s.debtDelta < -EPS) out.push("repay");
  return out;
}
