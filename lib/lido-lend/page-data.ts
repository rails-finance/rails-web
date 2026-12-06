// The reads of one Lido Lend position page and of the market page, shared by
// the routes that draw them so a request makes them once (`cache`).
// SERVER-ONLY.

import { cache } from "react";
import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import {
  lidoLendFixtures,
  readLidoLendMarketControls,
  readLidoLendMarketState,
  readLidoLendPositions,
  readLidoLendTimeline,
} from "@/lib/sources/api/lido-lend";
import { lidoLendMarket, splitLidoLendPositionId, type LidoLendMarket } from "@/lib/lido-lend/deployment";
import { LidoLendHistoryLoading, nullWhileLoading } from "@/lib/lido-lend/loading";
import { loadLidoLendHead } from "@/lib/sources/chain/lido-lend-head";
import type { LidoLendHeadResponse } from "@/lib/lido-lend/head";
import {
  buildLidoLendTimeline,
  lidoLendMarketView,
  lidoLendSummary,
  type LidoLendMarketView,
  type LidoLendPositionSummary,
  type LidoLendTimeline,
} from "@/lib/lido-lend/rows";

export interface LidoLendPositionPage {
  market: LidoLendMarket;
  account: string;
  position: LidoLendPositionSummary | null;
  timeline: LidoLendTimeline | null;
  /** The reads answered from fixtures (development only). */
  fixtures: boolean;
  /** rails-server is still seeding the history (503 `incomplete`). */
  loading?: true;
}

/** One position's page, or null where the id names no Lido Lend market. */
export const loadLidoLendPosition = cache(async (positionId: string): Promise<LidoLendPositionPage | null> => {
  const { market: id, account } = splitLidoLendPositionId(positionId);
  const market = lidoLendMarket(id);
  if (!market) return null;
  const readerIp = await readerIpFromHeaders();
  let rows, raw;
  try {
    [rows, raw] = await Promise.all([
      readLidoLendPositions({ user: account, market: market.id, limit: 3 }, readerIp),
      readLidoLendTimeline(positionId, readerIp),
    ]);
  } catch (err) {
    if (err instanceof LidoLendHistoryLoading)
      return { market, account, position: null, timeline: null, fixtures: false, loading: true };
    throw err;
  }
  const mine = rows.rows.filter((r) => r.owner.toLowerCase() === account);
  const timeline = raw ? buildLidoLendTimeline(raw) : null;
  const summary = lidoLendSummary(mine);
  // The card counts actions, as the timeline does: the index counts logs, so
  // the activation steps attached to their actions come off.
  const steps = timeline ? Object.keys(timeline.attached).length : 0;
  return {
    market,
    account,
    position: summary && steps ? { ...summary, eventCount: Math.max(0, summary.eventCount - steps) } : summary,
    timeline,
    fixtures: lidoLendFixtures(),
  };
});

export interface LidoLendMarketPage {
  view: LidoLendMarketView;
  /** The market's lender vault as a position: its one supply position. */
  vault: LidoLendPositionSummary | null;
  /** The vault's open depositors, each a vault-side position, largest first
   *  (at most LIDO_LEND_DEPOSITORS_SHOWN); null where the read failed. */
  depositors: { rows: LidoLendPositionSummary[]; total: number } | null;
  /** The market at the head block (rates, the oracle's price); null where
   *  the read failed. */
  head: LidoLendHeadResponse | null;
  fixtures: boolean;
  /** rails-server is still seeding the history (503 `incomplete`). */
  loading?: true;
}

/** The depositors the market page lists under its vault. */
export const LIDO_LEND_DEPOSITORS_SHOWN = 25;

export const loadLidoLendMarket = cache(async (marketId: string): Promise<LidoLendMarketPage | null> => {
  const market = lidoLendMarket(marketId);
  if (!market) return null;
  const readerIp = await readerIpFromHeaders();
  let loading = false;
  // Only "history still loading" is soft; the controls reader turns its 404
  // (a market with no controller) into null; any other failure is thrown.
  const soft = <T>(p: Promise<T>) =>
    nullWhileLoading(p, () => {
      loading = true;
    });
  const [state, controls, vault, head, deps] = await Promise.all([
    soft(readLidoLendMarketState(readerIp)),
    soft(readLidoLendMarketControls(market.id, readerIp)),
    soft(readLidoLendPositions({ user: market.vault.address, market: market.id, side: ["lend"], limit: 1 }, readerIp)),
    loadLidoLendHead(market).catch((err) => {
      console.error("Lido Lend market head read failed:", err);
      return null;
    }),
    soft(readLidoLendPositions({ market: market.id, side: ["vault"], status: ["open"], limit: 200 }, readerIp)),
  ]);
  // Largest first, by shares: one vault, one rate.
  const depositorRows = (deps?.rows ?? [])
    .map((r) => lidoLendSummary([r]))
    .filter((p): p is LidoLendPositionSummary => p != null && (p.vault?.shares.n ?? 0) > 0)
    .sort((a, b) => (b.vault?.shares.n ?? 0) - (a.vault?.shares.n ?? 0));
  const vaultRows = vault?.rows.filter((r) => r.owner.toLowerCase() === market.vault.address) ?? [];
  return {
    view: lidoLendMarketView(market, state, controls),
    vault: lidoLendSummary(vaultRows),
    depositors: deps
      ? { rows: depositorRows.slice(0, LIDO_LEND_DEPOSITORS_SHOWN), total: deps.total ?? depositorRows.length }
      : null,
    head,
    fixtures: lidoLendFixtures(),
    ...(loading ? { loading: true as const } : {}),
  };
});
