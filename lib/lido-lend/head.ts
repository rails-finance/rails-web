// Lido Lend at the head block: what the core, the market's oracle, its
// interest rate model and its controller answer, and the figures the position
// card and the market page state from them. The arithmetic is Blue's (the
// core's view accrual, SharesMathLib, _isHealthy) and the controller's
// (_getMaxBorrow over active collateral only, zero below minActivationAmount),
// BigInt-exact; scripts/verify-lido-lend-chain.mjs checks it against mainnet.
//
// Two collateral figures, because the two contracts count differently: the
// core's health test (liquidation) counts all of position.collateral, active,
// activating and dust together; the controller's borrow and withdraw checks
// count active collateral only. LTV and the liquidation price are therefore
// against the total, and borrow capacity against active collateral.
//
// Everything is in WETH, the loan token: the oracle quotes wstETH in WETH and
// Lido Lend states no USD.
// Pure; relative imports only, so the unit tests read it.

import type { LidoLendMarket } from "./deployment";

const ZERO = BigInt(0);
const ONE = BigInt(1);
const WAD = BigInt("1000000000000000000");
const ORACLE_SCALE = BigInt(10) ** BigInt(36);
const VIRTUAL_ASSETS = ONE;
const VIRTUAL_SHARES = BigInt(1_000_000);
const SECONDS_PER_YEAR = 31_536_000;

/** The controller's positionOf(borrower), raw integers as decimal strings. */
export interface LidoLendBorrowerRaw {
  active: string;
  activating: string;
  dust: string;
  /** Unix seconds; "0" without a timer. */
  unlockTime: string;
  flagCount: string;
  banned: boolean;
  debtAssets: string;
  /** WAD; "0" when unset. */
  settlementLtv: string;
  isNextToSettle: boolean;
  personalSliceAssets: string;
  queueRootSliceAssets: string;
}

/** One head read, as the chain answered it. Raw integers as decimal strings. */
export interface LidoLendHeadRaw {
  blockNumber: number;
  /** The head block's time, unix seconds: the accrual anchor. */
  timestamp: number;
  /** market(id): [totalSupplyAssets, totalSupplyShares, totalBorrowAssets,
   *  totalBorrowShares, lastUpdate, fee]. */
  market: [string, string, string, string, string, string];
  /** The oracle's price(): WETH per wstETH, scaled 1e36. */
  price: string;
  /** The IRM's borrowRateView over the market's slots: per second, WAD. */
  ratePerSecond: string;
  /** position(id, user): [supplyShares, borrowShares, collateral]; absent on a
   *  market read. */
  position?: [string, string, string];
  /** The controller's positionOf(user); absent on a market read. */
  borrower?: LidoLendBorrowerRaw;
  /** The controller's collateralActivationConfig().minActivationAmount:
   *  active collateral below it backs no borrowing. */
  minActivationAmount?: string;
}

/** A figure: the raw integer and its human value. */
export interface HeadAmount {
  raw: string;
  n: number;
}

/** The market at the head: accrued to the block, as the core accrues on its
 *  next touch. */
export interface LidoLendHeadMarket {
  blockNumber: number;
  timestamp: number;
  /** Seconds since the market last accrued. */
  sinceUpdate: number;
  supplyAssets: HeadAmount;
  supplyShares: string;
  borrowAssets: HeadAmount;
  borrowShares: string;
  /** Borrowed ÷ supplied, at the accrued totals. */
  utilization: number;
  /** The fee as a fraction of interest. */
  fee: number;
  /** WETH per wstETH. */
  oraclePrice: number;
  priceRaw: string;
  /** borrowRateView × seconds a year. */
  borrowApr: number;
  /** e^(borrow APR) − 1. */
  borrowApy: number;
  /** Borrow APR × utilization × (1 − fee). */
  supplyApr: number;
  supplyApy: number;
  ratePerSecond: string;
}

export interface LidoLendHeadPosition {
  /** Total collateral (position.collateral): active, activating and dust. */
  collateral: HeadAmount;
  /** Its value in WETH at the oracle price (rounded down, as the core values it). */
  collateralValue: HeadAmount;
  /** Debt with interest to the head block (toAssetsUp over the accrued totals). */
  debt: HeadAmount;
  /** The supply shares' value (toAssetsDown over the accrued totals). */
  supplied: HeadAmount;
  supplyShares: string;
  borrowShares: string;
  /** Debt ÷ total collateral value; null without debt or price. */
  ltv: number | null;
  /** WETH per wstETH at which the debt reaches the LLTV on the total
   *  collateral; null without debt or collateral. */
  liquidationPrice: number | null;
  /** The core's _isHealthy over the total collateral; null without debt. */
  healthy: boolean | null;
  /** The controller's split; null where the controller did not answer. */
  split: {
    active: HeadAmount;
    activating: HeadAmount;
    dust: HeadAmount;
    /** Unix seconds; null without a timer. */
    unlockTime: number | null;
  } | null;
  /** Active collateral below the activation threshold backs nothing. */
  belowActivation: boolean;
  minActivation: HeadAmount | null;
  /** Active collateral value × LLTV, zero below the threshold; null without
   *  the controller's split. */
  capacity: HeadAmount | null;
  /** Capacity less debt, never below zero. */
  roomToBorrow: HeadAmount | null;
  /** Active collateral, capacity, room and the threshold test with the
   *  activating lot counted as active, for a lot Rails states as matured;
   *  null without the controller's split. */
  ifMatured: {
    active: HeadAmount;
    /** Null where the oracle gave no price. */
    capacity: HeadAmount | null;
    roomToBorrow: HeadAmount | null;
    belowActivation: boolean;
  } | null;
  banned: boolean | null;
  strikes: number | null;
  /** The borrower's own settlement LTV as a fraction; null when unset. */
  settlementLtv: number | null;
  isNextToSettle: boolean | null;
  personalSlice: HeadAmount | null;
  queueRootSlice: HeadAmount | null;
  /** The controller's debtAssets equals the debt computed here. */
  debtAgrees: boolean | null;
}

/** What /api/chain/lido-lend/position answers. */
/** The figures with the activating lot counted as active, where the head
 *  read holds an activating lot and the positions route states it as
 *  matured (`state`); else null. The card, its Explanation and the Markdown
 *  export all take this gate. */
export function lidoLendMatured(
  pos: LidoLendHeadPosition,
  state: string | null | undefined,
): LidoLendHeadPosition["ifMatured"] {
  return pos.split && pos.split.activating.n > 0 && state === "matured" ? pos.ifMatured : null;
}

export interface LidoLendHeadResponse {
  marketId: string;
  /** Lowercase; absent on a market read. */
  user?: string;
  raw: LidoLendHeadRaw;
  market: LidoLendHeadMarket;
  position: LidoLendHeadPosition | null;
  /** The answer came from the development fixtures. */
  fixture?: true;
}

// ── Blue's maths ─────────────────────────────────────────────────────────────

const big = (s: string | undefined | null): bigint => {
  if (s == null || s === "") return ZERO;
  try {
    return BigInt(s);
  } catch {
    return ZERO;
  }
};

export const wMulDown = (x: bigint, y: bigint): bigint => (x * y) / WAD;

/** SharesMathLib.toAssetsUp: a debt rounds up. */
export const toAssetsUp = (shares: bigint, totalAssets: bigint, totalShares: bigint): bigint => {
  const den = totalShares + VIRTUAL_SHARES;
  return (shares * (totalAssets + VIRTUAL_ASSETS) + den - ONE) / den;
};

/** SharesMathLib.toAssetsDown: a lender's claim rounds down. */
export const toAssetsDown = (shares: bigint, totalAssets: bigint, totalShares: bigint): bigint =>
  (shares * (totalAssets + VIRTUAL_ASSETS)) / (totalShares + VIRTUAL_SHARES);

const toSharesDown = (assets: bigint, totalAssets: bigint, totalShares: bigint): bigint =>
  (assets * (totalShares + VIRTUAL_SHARES)) / (totalAssets + VIRTUAL_ASSETS);

/** MathLib.wTaylorCompounded: the core's three-term compounding. */
export const wTaylorCompounded = (x: bigint, n: bigint): bigint => {
  const first = x * n;
  const second = (first * first) / (BigInt(2) * WAD);
  const third = (second * first) / (BigInt(3) * WAD);
  return first + second + third;
};

/** The market's totals accrued to `timestamp`, as _accrueInterest would:
 *  the interest to both totals, the fee minted as supply shares. */
export function accrueTotals(
  market: LidoLendHeadRaw["market"],
  ratePerSecond: bigint,
  timestamp: number,
): { supplyAssets: bigint; supplyShares: bigint; borrowAssets: bigint; borrowShares: bigint; sinceUpdate: number } {
  const [tsa, tss, tba, tbs, last, fee] = market.map(big);
  const sinceUpdate = Math.max(0, timestamp - Number(last));
  const interest = wMulDown(tba, wTaylorCompounded(ratePerSecond, BigInt(sinceUpdate)));
  const supplyAssets = tsa + interest;
  let supplyShares = tss;
  if (fee > ZERO && interest > ZERO) {
    const feeAmount = wMulDown(interest, fee);
    supplyShares += toSharesDown(feeAmount, supplyAssets - feeAmount, tss);
  }
  return { supplyAssets, supplyShares, borrowAssets: tba + interest, borrowShares: tbs, sinceUpdate };
}

const human = (raw: bigint, decimals: number): HeadAmount => ({
  raw: raw.toString(),
  n: Number(raw) / 10 ** decimals,
});

/** The market's figures at the head. */
export function lidoLendHeadMarket(raw: LidoLendHeadRaw, m: LidoLendMarket): LidoLendHeadMarket {
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const rate = big(raw.ratePerSecond);
  const t = accrueTotals(raw.market, rate, raw.timestamp);
  const fee = Number(big(raw.market[5])) / 1e18;
  const utilization =
    t.supplyAssets > ZERO ? Number((t.borrowAssets * BigInt(1_000_000)) / t.supplyAssets) / 1_000_000 : 0;
  const borrowApr = (Number(rate) / 1e18) * SECONDS_PER_YEAR;
  const supplyApr = borrowApr * utilization * (1 - fee);
  const price = big(raw.price);
  return {
    blockNumber: raw.blockNumber,
    timestamp: raw.timestamp,
    sinceUpdate: t.sinceUpdate,
    supplyAssets: human(t.supplyAssets, L),
    supplyShares: t.supplyShares.toString(),
    borrowAssets: human(t.borrowAssets, L),
    borrowShares: t.borrowShares.toString(),
    utilization,
    fee,
    oraclePrice: price > ZERO ? Number(price) / 10 ** (36 + L - C) : 0,
    priceRaw: price.toString(),
    borrowApr,
    borrowApy: Math.expm1(borrowApr),
    supplyApr,
    supplyApy: Math.expm1(supplyApr),
    ratePerSecond: rate.toString(),
  };
}

/** The position's figures at the head; null on a market read. */
export function lidoLendHeadPosition(raw: LidoLendHeadRaw, m: LidoLendMarket): LidoLendHeadPosition | null {
  if (!raw.position) return null;
  const L = m.loan.decimals;
  const C = m.collateral.decimals;
  const lltv = big(m.lltvRaw);
  const price = big(raw.price);
  const t = accrueTotals(raw.market, big(raw.ratePerSecond), raw.timestamp);
  const [ssh, bsh, coll] = raw.position.map(big);
  const debt = bsh > ZERO ? toAssetsUp(bsh, t.borrowAssets, t.borrowShares) : ZERO;
  const supplied = ssh > ZERO ? toAssetsDown(ssh, t.supplyAssets, t.supplyShares) : ZERO;
  const collValue = (coll * price) / ORACLE_SCALE;
  const maxBorrowTotal = wMulDown(collValue, lltv);
  /** What collateral backs at the LLTV; null where the oracle gave no price. */
  const backs = (c: bigint) => (price > ZERO ? wMulDown((c * price) / ORACLE_SCALE, lltv) : null);
  const b = raw.borrower;
  const active = b ? big(b.active) : null;
  const minActivation = raw.minActivationAmount != null ? big(raw.minActivationAmount) : null;
  const below = active != null && minActivation != null && active < minActivation;
  const capacity = active == null || minActivation == null ? null : below ? ZERO : backs(active);
  // The same three with the activating lot counted as active: Rails states
  // a lot past its unlock time that nothing holds as active (the positions
  // route's activation state "matured") before the controller records it.
  const grown = b && active != null ? active + big(b.activating) : null;
  const belowGrown = grown != null && minActivation != null && grown < minActivation;
  const capGrown = grown == null || minActivation == null ? null : belowGrown ? ZERO : backs(grown);
  const unlock = b ? Number(big(b.unlockTime)) : 0;
  const sltv = b ? big(b.settlementLtv) : ZERO;
  return {
    collateral: human(coll, C),
    collateralValue: human(collValue, L),
    debt: human(debt, L),
    supplied: human(supplied, L),
    supplyShares: ssh.toString(),
    borrowShares: bsh.toString(),
    ltv: debt > ZERO && collValue > ZERO ? Number(debt) / Number(collValue) : null,
    liquidationPrice:
      debt > ZERO && coll > ZERO && lltv > ZERO
        ? Number(debt) / 10 ** L / ((Number(coll) / 10 ** C) * (Number(lltv) / 1e18))
        : null,
    healthy: debt > ZERO && price > ZERO ? maxBorrowTotal >= debt : null,
    split: b
      ? {
          active: human(big(b.active), C),
          activating: human(big(b.activating), C),
          dust: human(big(b.dust), C),
          unlockTime: unlock > 0 ? unlock : null,
        }
      : null,
    belowActivation: below && active != null && active > ZERO,
    minActivation: minActivation != null ? human(minActivation, C) : null,
    capacity: capacity != null ? human(capacity, L) : null,
    roomToBorrow: capacity != null ? human(capacity > debt ? capacity - debt : ZERO, L) : null,
    ifMatured:
      grown != null && minActivation != null
        ? {
            active: human(grown, C),
            capacity: capGrown != null ? human(capGrown, L) : null,
            roomToBorrow: capGrown != null ? human(capGrown > debt ? capGrown - debt : ZERO, L) : null,
            belowActivation: belowGrown && grown > ZERO,
          }
        : null,
    banned: b ? b.banned : null,
    strikes: b ? Number(big(b.flagCount)) : null,
    settlementLtv: b && sltv > ZERO ? Number(sltv) / 1e18 : null,
    isNextToSettle: b ? b.isNextToSettle : null,
    personalSlice: b ? human(big(b.personalSliceAssets), L) : null,
    queueRootSlice: b ? human(big(b.queueRootSliceAssets), L) : null,
    debtAgrees: b ? big(b.debtAssets) === debt : null,
  };
}

/** One answer from one head read. */
export function lidoLendHead(
  raw: LidoLendHeadRaw,
  m: LidoLendMarket,
  user?: string,
  fixture = false,
): LidoLendHeadResponse {
  return {
    marketId: m.id,
    ...(user ? { user: user.toLowerCase() } : {}),
    raw,
    market: lidoLendHeadMarket(raw, m),
    position: lidoLendHeadPosition(raw, m),
    ...(fixture ? { fixture: true as const } : {}),
  };
}

/** The oracle price one event met: price() at the end of the block before
 *  the event's, the state its transaction started from. */
export interface LidoLendAtBlockResponse {
  marketId: string;
  /** The event's block. */
  block: number;
  /** The block the price was read at: the one before the event's. */
  priceBlock: number;
  priceRaw: string;
  /** WETH per wstETH. */
  price: number;
  fixture?: true;
}

/** The places of the oracle's price(): 1e36 + loan decimals − collateral decimals. */
export const oraclePlaces = (m: LidoLendMarket): number => 36 + m.loan.decimals - m.collateral.decimals;

/** price() at the oracle's scale as WETH per wstETH. */
export function oraclePriceOf(priceRaw: string, m: LidoLendMarket): number {
  const p = big(priceRaw);
  return p > ZERO ? Number(p) / 10 ** oraclePlaces(m) : 0;
}

/** The position's LTV at an event: debt ÷ (collateral × price); null without
 *  debt, collateral or price. */
export function ltvAt(debt: number | null, collateral: number | null, price: number): number | null {
  if (debt == null || collateral == null || !(debt > 0) || !(collateral > 0) || !(price > 0)) return null;
  return debt / (collateral * price);
}
