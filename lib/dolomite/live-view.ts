// A Dolomite account's card view with the live core read on it.
//
// The balances: each line takes the core's getAccountBalances amount for its
// market. The status: an account the index calls closed that the core says
// holds or owes something is open, on the core's balances; its newest events
// are not listed yet. A read older than the newest listed event does not
// speak for the account after it.
//
// Client-safe.

import type { DolomitePositionView } from "@/components/protocol/dolomite/dolomite-position-card";
import type { DolomiteChainBalance, DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { unlistedDebts, type StatedDebts } from "@/lib/shared/unlisted-debt";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { serverReadOf } from "@/lib/shared/server-head-read";

type Line = DolomitePositionView["supplies"][number];

const unsigned = (raw: string) => raw.replace("-", "");

/** The view's prices and rates, with the read's for a market it has none of. */
const marketsOf = (view: DolomitePositionView, read: readonly DolomiteChainBalance[]) => ({
  priceByMarket: {
    ...Object.fromEntries(read.flatMap((b) => (b.priceUsd == null ? [] : [[String(b.marketId), b.priceUsd]]))),
    ...view.priceByMarket,
  },
  ratesByMarket: {
    ...Object.fromEntries(
      read.map((b) => [String(b.marketId), { borrowAprPct: b.borrowAprPct, supplyAprPct: b.supplyAprPct }]),
    ),
    ...view.ratesByMarket,
  },
});

/** `newestBlock`: the newest listed event's block, 0 where none is listed.
 *  `unlisted` (`dolomiteUnlistedDebts`): an open account owes these too. */
export function dolomiteLiveView(
  view: DolomitePositionView,
  chain: DolomiteChainResponse,
  newestBlock: number,
  unlisted: readonly { key: string }[] = [],
): DolomitePositionView {
  const readBy = serverReadOf(chain);
  const live = (b: DolomiteChainBalance) => ({ current: Math.abs(b.wei), currentRaw: unsigned(b.weiRaw), readBy });
  const line = (b: DolomiteChainBalance): Line => ({
    marketId: b.marketId,
    symbol: b.symbol,
    decimals: b.decimals,
    token: b.token,
    par: Number(unsigned(b.parRaw)) / 10 ** b.decimals,
    parRaw: b.parRaw,
    ...live(b),
  });
  if (view.status === "open") {
    const upgrade = (lines: Line[], side: 1 | -1) =>
      lines.map((l) => {
        const m = chain.balances.find((b) => b.marketId === l.marketId);
        // Upgrade only when the live leg sits on the SAME side of zero — a
        // sign flip since the index snapshot is a real state change the
        // replayed row should keep narrating until the index catches up.
        return m && Math.sign(m.wei) === side ? { ...l, ...live(m), indexUnread: undefined } : l;
      });
    const more = chain.balances.filter((b) => unlisted.some((d) => d.key === String(b.marketId)));
    return {
      ...view,
      ...marketsOf(view, more),
      supplies: upgrade(view.supplies, 1),
      borrows: [...upgrade(view.borrows, -1), ...more.map(line)],
    };
  }
  // The index's test for open: any balance at all, by the stored par.
  const held = chain.balances.filter((b) => /[1-9]/.test(b.parRaw));
  if (chain.chainStale || held.length === 0 || chain.blockNumber < newestBlock) return view;
  const lines = (owed: boolean) => held.filter((b) => b.parRaw.startsWith("-") === owed).map(line);
  return {
    ...view,
    status: "open",
    supplies: lines(false),
    borrows: lines(true),
    ...marketsOf(view, held),
  };
}

/** A row's market after it, by the core's key: below zero is a debt. */
const statedDebts: StatedDebts = (d) => [
  [d.marketId == null ? "" : String(d.marketId), d.balanceAfter == null ? null : -Number(d.balanceAfter)],
];

/** The debts the live read finds in markets the account's events show none in.
 *  `view`: the index's, before the read is put on it. */
export function dolomiteUnlistedDebts(
  view: Pick<DolomitePositionView, "borrows">,
  chain: DolomiteChainResponse | null,
  events: readonly BaseActivityEvent[],
) {
  if (!chain || chain.chainStale) return [];
  return unlistedDebts(
    chain.balances
      .filter((b) => b.wei < 0)
      .map((b) => ({
        key: String(b.marketId),
        symbol: b.symbol,
        amount: -b.wei,
        raw: unsigned(b.weiRaw),
        decimals: b.decimals,
        priceUsd: b.priceUsd,
      })),
    view.borrows.map((b) => String(b.marketId)),
    { events },
    chain.blockNumber,
    statedDebts,
  );
}
