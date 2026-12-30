// Polaris — the window between a CDP's own touches, split into its two causes.
// ----------------------------------------------------------------------------
// Between two touches a CDP's STATED figures do not move: `getCDP(id).coll` and
// `.debt` are the slots written at the last touch and nothing rewrites them
// until the next one. So over that window exactly two things can change what
// the position is worth at the market's own feed, and the chain states both:
//
//   the feed      the price of pETH in the market's stablecoin moved, against
//                 the collateral the CDP stated at that touch
//   the protocol  the legs that accrue between touches and settle at the next
//                 one — interest charged, the Health Rate's stability
//                 gain, the pETH reward on the debt, and the PSM's pro-rata
//                 share of every mint and redemption since
//
// and they sum, by construction, to the whole move in the CDP's equity at the
// feed. Every input is a getter the overlay already reads separately, plus the
// price at the touch's own block from the oracle-at-block lane:
//
//   equityNow    = (coll + mrColl + bcGain) × priceNow
//                  − (debt + interest + mrDebt − stables)      [entire*, at head]
//   equityAtTouch = coll × priceAtTouch − debt                 [the stated slots]
//   feed          = coll × (priceNow − priceAtTouch)
//   protocol      = (mrColl + bcGain) × priceNow
//                   − interest − mrDebt + stables
//   feed + protocol ≡ equityNow − equityAtTouch
//
// This is the one window where the split is a fact rather than a choice: it
// needs no cost basis, because the holder did nothing inside it. Anything
// wider — a life, a chosen date — needs a price for the holder's own deposits,
// which is a decision about basis and not a fact of the chain, and Rails does
// not make it (the same stance the "Equity at the feed" stat carries).
//
// NOT a profit, NOT a return: no percentage, no colour, no verdict. The words
// are "moved" and "changed", and each figure carries its own receipt.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isPolarisEvent } from "@/lib/shared/types/event-shape";
import { flowsReconcile } from "@/lib/shared/chain-truth-economics";
import type { MedianiserState } from "@/lib/polaris/medianiser-state";
import { polarisEquityAtFeed, polarisPendingAtFeed } from "@/lib/polaris/economics";
import { formatCompact } from "@/lib/shared/format-compact";
import { numberText } from "@/lib/utils/format";

/** The overlay fields this needs — a structural subset of PolarisChainResponse
 *  so the markdown export and the verifier can pass a plain object. */
export interface PolarisSinceTouchChain {
  blockNumber: number;
  blockTimestamp: number;
  isOpen: boolean;
  chainStale?: boolean;
  recordedColl: number;
  recordedDebt: number;
  entireColl: number;
  entireDebt: number;
  accruedInterest: number;
  accruedStables: number;
  bcTokenGain: number;
  mintRedeemCollChange: number;
  mintRedeemDebtChange: number;
  lastTouchTime: number;
  /** The market's figures at the head block, for the row's Limits panel;
   *  optional so the export and the verifier can leave them out. */
  primaryRate?: number | null;
  reserveToDebtRatio?: number | null;
  price?: {
    pethInDebt: number | null;
    curve?: number | null;
    ethUsd?: number | null;
    xauUsd?: number | null;
    xauState?: MedianiserState | null;
    ethState?: MedianiserState | null;
  } | null;
}

/** One end of the window's price, with the legs the feed is built from —
 *  `previewPrice() = curve × ethUsd ÷ xauUsd` on GOLDp, `× ethInDebt` on USDp.
 *  The legs are stated, never split into shares of the figure: apportioning
 *  one move between three multiplicative legs is a choice of index, not a
 *  fact, and this module states only facts. */
export interface PolarisFeedEnd {
  block: number;
  timestamp: number;
  pethInDebt: number;
  curve?: number;
  ethUsd?: number;
  xauUsd?: number;
  /** The head end only: each medianiser's oracles flagged live (ui-jobs 921). */
  xauState?: MedianiserState | null;
  ethState?: MedianiserState | null;
}

export interface PolarisSinceLastTouch {
  from: PolarisFeedEnd;
  to: PolarisFeedEnd;
  /** The slots the CDP stated at that touch — the quantities the feed term is
   *  measured against, read from the chain's own `getCDP`, not replayed. */
  collAtTouch: number;
  debtAtTouch: number;
  equityAtTouch: number;
  equityNow: number;
  /** collAtTouch × (priceNow − priceAtTouch). */
  feed: number;
  /** The pending legs, valued at the feed now. */
  protocol: number;
  /** feed + protocol — equal to equityNow − equityAtTouch by construction. */
  total: number;
  /** The protocol term's legs, each in the market's stablecoin. `psm` is the
   *  net of its two legs (pETH taken or added at the feed now, against the
   *  debt cleared or added); the raw token legs ride alongside for the
   *  receipt, because a redemption share moves both sides at once. */
  legs: {
    interest: number;
    stabilityGain: number;
    reward: number;
    psm: number;
  };
  raw: {
    psmColl: number;
    psmDebt: number;
    reward: number;
  };
  /** The CDP's figures at the feed, the protocol's view calls at the head
   *  block: the stated slots with the pending legs (`getCDPEntireColl`,
   *  `getCDPEntireDebt`), and the two debt legs in the stablecoin. */
  atFeed: {
    coll: number;
    debt: number;
    accruedInterest: number;
    accruedStables: number;
    primaryRate: number | null;
    reserveToDebt: number | null;
  };
  /** Seconds between the touch's block header and the head block's. */
  elapsedSeconds: number;
  /** The last touch is the open (the CDP's one non-transfer row): the window
   *  is the CDP's whole life, and the row says "Since its open". */
  sinceOpen: boolean;
}

const DUST = 1e-9;

/** Both ends' prices and the stated slots, or null where the window cannot be
 *  stated honestly. Null — never a partial or a dash — when: the CDP is closed
 *  or the overlay is stale (there is no live end); the collateral is zero (the
 *  feed term is meaningless); the index's last touch is not the chain's
 *  (`lastTouchTime` disagrees, so the row's price is not this window's
 *  opening price); the newest row's resulting figures disagree with the
 *  chain's own slots (the index is behind a touch); the last touch carries
 *  no price yet (the oracle-at-block lane has not reached its block); or the
 *  identity does not close. A window nothing has happened in is also null:
 *  a CDP touched seconds ago has nothing to say. */
export function polarisSinceLastTouch(
  chain: PolarisSinceTouchChain,
  events: BaseActivityEvent[],
): PolarisSinceLastTouch | null {
  const priceNow = chain.price?.pethInDebt;
  if (!chain.isOpen || chain.chainStale || !chain.price || !(priceNow != null && priceNow > 0)) return null;
  if (!(chain.recordedColl > 0) || !(chain.lastTouchTime > 0) || !(chain.blockTimestamp > 0)) return null;

  const touches = events
    .filter((e) => isPolarisEvent(e) && e.context.data.eventType !== "transfer")
    .sort((a, b) => a.blockNumber - b.blockNumber || a.id.localeCompare(b.id));
  const last = touches[touches.length - 1];
  if (!last || !isPolarisEvent(last)) return null;
  const d = last.context.data;

  // The row must BE the chain's last touch, three ways: its block header, and
  // the two slots it left behind. Any disagreement means the index is behind
  // the chain (or ahead of the overlay's block) and the window's opening price
  // would be the wrong block's.
  if (last.timestamp !== chain.lastTouchTime) return null;
  const collAtTouch = Number(d.newColl);
  const debtAtTouch = Number(d.newDebt);
  if (!Number.isFinite(collAtTouch) || !Number.isFinite(debtAtTouch)) return null;
  const slotTol = Math.max(Math.abs(chain.recordedColl), 1) * 1e-9;
  const debtTol = Math.max(Math.abs(chain.recordedDebt), 1) * 1e-9;
  if (Math.abs(collAtTouch - chain.recordedColl) > slotTol) return null;
  if (Math.abs(debtAtTouch - chain.recordedDebt) > debtTol) return null;

  const priceAtTouch = d.priceAtBlock?.pethInDebt;
  if (!(priceAtTouch != null && priceAtTouch > 0)) return null;

  // Stables a touch minted to the holder are in `debtAtTouch` (the touch wrote
  // the debt at zero), and a debt below zero now is owed to the holder: both
  // ends count the debt signed, as the card's equity does.
  const equityAtTouch = polarisEquityAtFeed(collAtTouch, debtAtTouch, priceAtTouch);
  const equityNow = polarisEquityAtFeed(chain.entireColl, chain.entireDebt, priceNow);
  const feed = collAtTouch * (priceNow - priceAtTouch);
  const pending = polarisPendingAtFeed(chain, priceNow);
  const legs = {
    interest: pending.interest,
    stabilityGain: pending.stabilityGain,
    reward: pending.reward,
    psm: pending.psm,
  };
  const protocol = legs.interest + legs.stabilityGain + legs.reward + legs.psm;
  const total = feed + protocol;

  // The gate is the identity itself: if the two terms do not add up to the
  // move in equity at the feed, the window is not the one the chain describes
  // and nothing is stated. (They do, by construction, from these getters.)
  if (!flowsReconcile(total, equityNow - equityAtTouch)) return null;
  if (Math.abs(feed) < DUST && Math.abs(protocol) < DUST) return null;

  return {
    from: {
      block: last.blockNumber,
      timestamp: last.timestamp,
      pethInDebt: priceAtTouch,
      curve: d.priceAtBlock?.curve ?? undefined,
      ethUsd: d.priceAtBlock?.ethUsd ?? undefined,
      xauUsd: d.priceAtBlock?.xauUsd ?? undefined,
    },
    to: {
      block: chain.blockNumber,
      timestamp: chain.blockTimestamp,
      pethInDebt: priceNow,
      curve: chain.price.curve ?? undefined,
      ethUsd: chain.price.ethUsd ?? undefined,
      xauUsd: chain.price.xauUsd ?? undefined,
      xauState: chain.price.xauState ?? null,
      ethState: chain.price.ethState ?? null,
    },
    collAtTouch,
    debtAtTouch,
    equityAtTouch,
    equityNow,
    feed,
    protocol,
    total,
    legs,
    raw: {
      psmColl: chain.mintRedeemCollChange,
      psmDebt: chain.mintRedeemDebtChange,
      reward: chain.bcTokenGain,
    },
    atFeed: {
      coll: chain.entireColl,
      debt: chain.entireDebt,
      accruedInterest: chain.accruedInterest,
      accruedStables: chain.accruedStables,
      primaryRate: chain.primaryRate ?? null,
      reserveToDebt: chain.reserveToDebtRatio ?? null,
    },
    elapsedSeconds: Math.max(0, chain.blockTimestamp - last.timestamp),
    sinceOpen: touches.length === 1,
  };
}

/** The same price grain the card's formatPethPrice uses, restated here so this
 *  module stays free of component imports (the markdown export loads it). */
const formatPrice = (p: number): string => {
  if (p < 0.01) return "<0.01";
  if (p < 1) return p.toFixed(3);
  if (p < 100) return p.toFixed(2);
  return numberText(p, { maximumFractionDigits: 0 });
};

/** "+120.004 GOLDp" / "−0.229 GOLDp", the real minus sign. */
export const signedFigure = (n: number, unit: string): string =>
  `${n >= 0 ? "+" : "−"}${formatCompact(Math.abs(n))} ${unit}`;

/** The window's label: "Since its open" where the last touch is the open,
 *  the one window where a whole-life statement is a fact. */
export const polarisSinceLabel = (w: PolarisSinceLastTouch): string =>
  w.sinceOpen ? "Since its open" : "Since its last event";

export type PolarisProtocolLegKey = "psm" | "reward" | "interest" | "stabilityGain";

export interface PolarisProtocolLeg {
  key: PolarisProtocolLegKey;
  name: string;
  /** In the market's stablecoin, at the feed now. */
  value: number;
}

/** The protocol term's legs, largest first, each drawn as its own line on the
 *  row and named in the sentence. A leg at dust is left out. */
export function polarisProtocolLegs(w: PolarisSinceLastTouch): PolarisProtocolLeg[] {
  const named: PolarisProtocolLeg[] = [
    // The share is the net of every mint and redemption since the touch, so
    // it is named as a net, never after one of the two trades.
    { key: "psm", name: "the net peg stability module (PSM) share", value: w.legs.psm },
    { key: "reward", name: "the pETH reward", value: w.legs.reward },
    { key: "interest", name: "interest charged", value: w.legs.interest },
    { key: "stabilityGain", name: "the stability gain", value: w.legs.stabilityGain },
  ];
  return named.filter((l) => Math.abs(l.value) > DUST).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/** One sentence, the same words the strip and the markdown export both use. */
export function polarisSinceLastTouchSentence(w: PolarisSinceLastTouch, stable: string): string {
  const legs = polarisProtocolLegs(w);
  const made = legs.length > 0 ? ` (${legs.map((l) => `${l.name} ${signedFigure(l.value, stable)}`).join(", ")})` : "";
  return (
    `${polarisSinceLabel(w)} at block ${w.from.block.toLocaleString("en-US")}, the feed moved pETH from ` +
    `${formatPrice(w.from.pethInDebt)} to ${formatPrice(w.to.pethInDebt)} ${stable}, worth ` +
    `${signedFigure(w.feed, stable)} on the collateral the position stated then, and the protocol added ` +
    `${signedFigure(w.protocol, stable)}${made} — together ${signedFigure(w.total, stable)}, the whole ` +
    `change in its equity at the feed.`
  );
}
