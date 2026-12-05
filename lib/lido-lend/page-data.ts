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
}

/** One position's page, or null where the id names no Lido Lend market. */
export const loadLidoLendPosition = cache(async (positionId: string): Promise<LidoLendPositionPage | null> => {
  const { market: id, account } = splitLidoLendPositionId(positionId);
  const market = lidoLendMarket(id);
  if (!market) return null;
  const readerIp = await readerIpFromHeaders();
  const [rows, raw] = await Promise.all([
    readLidoLendPositions({ user: account, market: market.id, limit: 1 }, readerIp),
    readLidoLendTimeline(positionId, readerIp),
  ]);
  const row = rows.rows.find((r) => r.borrower.toLowerCase() === account);
  return {
    market,
    account,
    position: row ? lidoLendSummary(row) : null,
    timeline: raw ? buildLidoLendTimeline(raw) : null,
    fixtures: lidoLendFixtures(),
  };
});

export interface LidoLendMarketPage {
  view: LidoLendMarketView;
  /** The market's lender vault as a position: its one supply position. */
  vault: LidoLendPositionSummary | null;
  fixtures: boolean;
}

export const loadLidoLendMarket = cache(async (marketId: string): Promise<LidoLendMarketPage | null> => {
  const market = lidoLendMarket(marketId);
  if (!market) return null;
  const readerIp = await readerIpFromHeaders();
  const [state, controls, vault] = await Promise.all([
    readLidoLendMarketState(readerIp).catch(() => null),
    readLidoLendMarketControls(market.id, readerIp).catch(() => null),
    readLidoLendPositions({ user: market.vault.address, market: market.id, limit: 1 }, readerIp).catch(() => null),
  ]);
  const vaultRow = vault?.rows.find((r) => r.borrower.toLowerCase() === market.vault.address);
  return {
    view: lidoLendMarketView(market, state, controls),
    vault: vaultRow ? lidoLendSummary(vaultRow) : null,
    fixtures: lidoLendFixtures(),
  };
});
