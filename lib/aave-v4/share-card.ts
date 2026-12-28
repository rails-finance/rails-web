// Aave V4 spoke position → share-card model. The bridge between
// `loadAaveV4SpokeTail`'s `chain`/`events` legs (the same server tail the
// spoke page itself awaits) and the shared card renderer — no second read.
//
// Unlike the other pooled-lender families in this batch, a V4 spoke card's
// USD headline (`totalSupplyUsd`/`totalDebtUsd`/peak USD in
// components/protocol/aave-v4/aave-v4-spoke-card.tsx) is priced entirely off
// a live on-chain-oracle fetch the position page makes CLIENT-SIDE
// (`useAaveV4OraclePrices`, DefiLlama-backed otherwise) — nothing in this
// server tail carries a price. So this mapper states token amounts instead:
// the largest reserve on each side, live from the spoke contract read
// (`tail.chain`) when open, or the largest per-reserve lifetime peak
// (`calculateAaveEconomics`, run price-free over this spoke's own events)
// when terminal — the same reduction `patchReservesWithChain` /
// `groupBySpoke` run, just without the price multiply neither of them needs
// for the token-unit fields.

import { aaveV4Held, aaveV4Owed } from "@/lib/aave-v4/last-balances";
import { isAaveV4PositionEvent } from "@/lib/aave-v4/flows-timeline";
import { aaveV4OpenState } from "@/lib/aave-v4/holds";
import { aaveV4Ending, aaveV4LatestLife, aaveV4LiquidationTimes } from "@/lib/aave-v4/latest-life";
import { groupBySpoke } from "@/lib/aave-v4/spoke-cards";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { scaleChainBalance, type AaveV4SpokePositionChainResponse } from "@/lib/api/fetch-aave-v4-spoke-position";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import type { AaveV4ServedStatus } from "@/lib/api/fetch-aave-v4";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { CARD_VOCAB, ratioLabel } from "@/lib/shared/card-vocab";
import { shortSubject } from "@/lib/shared/page-metadata";
import type { PositionCardModel } from "@/lib/share/position-card";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { formatCompact } from "@/lib/shared/format-compact";

/** Neutral HF headline — matches the V3/Spark mappers' identical reading (the
 *  ratio stops meaning anything as a number once it clears 100). */
function hfLabel(hf: number): string {
  return hf >= 100 ? "∞" : hf.toFixed(2);
}

interface Amount {
  symbol: string;
  amount: number;
}

function largest(amounts: Amount[]): Amount | null {
  let best: Amount | null = null;
  for (const a of amounts) {
    if (a.amount > 0 && (!best || a.amount > best.amount)) best = a;
  }
  return best;
}

function chainAmounts(
  chain: AaveV4SpokePositionChainResponse,
  pick: (r: AaveV4SpokePositionChainResponse["reserves"][number]) => string,
): Amount[] {
  // A token held on two hubs is one amount, both balances added.
  const by = new Map<string, number>();
  for (const r of chain.reserves) by.set(r.symbol, (by.get(r.symbol) ?? 0) + scaleChainBalance(pick(r), r.decimals));
  return [...by].map(([symbol, amount]) => ({ symbol, amount })).filter((a) => a.amount > 0);
}

export function aaveV4SpokeShareCardModel(
  tail: {
    chain: AaveV4SpokePositionChainResponse | null;
    events: BaseActivityEvent[] | null;
    /** The spoke's events over its whole life, where the read was a window. */
    spokeTotalEvents?: number | null;
    /** The read left events out and could not count them. */
    leftOutUnknown?: boolean;
    servedStatus?: AaveV4ServedStatus | null;
  },
  wallet: string,
  // `session` defaults to the Ethereum row; the Base wrapper
  // (`lib/aave-v4-base/share-card.ts`) passes "aave-v4-base" so the card's
  // fallback and label resolve to that deployment's own roster entry.
  opts: { spokeName: string; market: string; session?: SessionProtocol },
): PositionCardModel | null {
  const chain = tail.chain && !tail.chain.chainStale ? tail.chain : null;
  const held = (tail.events ?? []).filter(
    (e) => isAaveV4Event(e) && (e.context.data.spokeName ?? "Main") === opts.spokeName,
  );
  // The position's: the rows the wallet owns.
  const spokeEvents = held.filter((e) => isAaveV4PositionEvent(e, wallet, opts.spokeName));
  // Price-free: `calculateAaveEconomics` only needs a `prices` map for its USD
  // fields (peakSupplyUsd/peakDebtUsd, left unused below) — the per-reserve
  // token peaks and the terminal/liquidated read are pure event reductions.
  const group = groupBySpoke(spokeEvents)[0];
  const economics = group?.result ?? null;

  const chainSupplies = chain ? chainAmounts(chain, (r) => r.supplyBalanceRaw) : [];
  const chainBorrows = chain ? chainAmounts(chain, (r) => r.debtBalanceRaw) : [];

  // The chain read is the authoritative "right now" (matches
  // `patchSpokeCardWithChain`'s own isClosed rule); without one — a failed or
  // skipped chain fetch — fall back to the event-derived running balance the
  // same way: the last event's, at its date (lib/aave-v4/last-balances.ts).
  const fallbackSupplies: Amount[] = [];
  const fallbackBorrows: Amount[] = [];
  if (!chain && economics) {
    for (const r of economics.reserves) {
      const supply = aaveV4Held(r);
      const debt = aaveV4Owed(r);
      if (supply > 0) fallbackSupplies.push({ symbol: r.symbol, amount: supply });
      if (debt > 0) fallbackBorrows.push({ symbol: r.symbol, amount: debt });
    }
  }
  const supplies = chain ? chainSupplies : fallbackSupplies;
  const borrows = chain ? chainBorrows : fallbackBorrows;
  // Open or closed as the live card decides it; null where nothing says.
  const whole = !tail.leftOutUnknown && (tail.spokeTotalEvents == null || held.length >= tail.spokeTotalEvents);
  const life = whole ? aaveV4LatestLife(spokeEvents, opts.spokeName) : null;
  const state = aaveV4OpenState({ lastLife: life, totalDebtUsd: 0 }, chain, spokeEvents, tail.servedStatus);
  const open = state?.holds === true;

  const peakSupplies: Amount[] = economics
    ? economics.reserves.filter((r) => r.peakSupply > 0).map((r) => ({ symbol: r.symbol, amount: r.peakSupply }))
    : [];
  const peakBorrows: Amount[] = economics
    ? economics.reserves.filter((r) => r.peakDebt > 0).map((r) => ({ symbol: r.symbol, amount: r.peakDebt }))
    : [];

  // A closed spoke and a spoke this wallet never touched both read as zero
  // reserves — a recorded peak (or the spoke's own event history existing at
  // all) is what tells them apart. Without either, this degrades to the
  // static card rather than asserting "Closed" over a spoke never opened.
  if (!open && !economics) return null;

  const stats: PositionCardModel["stats"] = [];
  let status: string | undefined;

  if (open) {
    status = "Open";
    const topSupply = largest(supplies);
    if (topSupply)
      stats.push({ label: CARD_VOCAB.collateral, value: `${formatCompact(topSupply.amount)} ${topSupply.symbol}` });
    const topDebt = largest(borrows);
    if (topDebt) stats.push({ label: CARD_VOCAB.debt, value: `${formatCompact(topDebt.amount)} ${topDebt.symbol}` });
    if (chain?.healthFactor != null && chain.healthFactor > 0) {
      stats.push({ label: ratioLabel("pooled"), value: hfLabel(chain.healthFactor) });
    }
  } else {
    // The live card's outcome word.
    const { liquidated } = aaveV4Ending(life, tail.servedStatus, aaveV4LiquidationTimes(spokeEvents));
    if (state) status = liquidated ? "Liquidated" : "Closed";
    // A peak the events do not settle, or a window of them, names no amount.
    const topSupply = largest(peakSupplies);
    if (topSupply && (!whole || economics?.peakSupplyWithheld))
      stats.push({ label: CARD_VOCAB.peakCollateral, value: NO_FIGURE });
    else if (topSupply)
      stats.push({ label: CARD_VOCAB.peakCollateral, value: `${formatCompact(topSupply.amount)} ${topSupply.symbol}` });
    const topDebt = largest(peakBorrows);
    if (topDebt && (!whole || economics?.peakDebtWithheld))
      stats.push({ label: CARD_VOCAB.peakDebt, value: NO_FIGURE });
    else if (topDebt)
      stats.push({ label: CARD_VOCAB.peakDebt, value: `${formatCompact(topDebt.amount)} ${topDebt.symbol}` });
  }

  return {
    session: opts.session ?? "aave-v4",
    subject: shortSubject(wallet),
    market: opts.market,
    status,
    stats,
    asOf: open && !chain && group?.balancesAsOf ? new Date(group.balancesAsOf.at * 1000) : new Date(),
  };
}
