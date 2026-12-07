// The CoW trade page's read (ui-jobs 988), on the server: the trades route
// from just past the trade (`before=<id+1>&limit=1`), so the page's first row
// is the trade, and the tokens the answer names. One read per request,
// shared by the page, its metadata, its image and its Markdown route.

import { cache } from "react";
import { CowReadError, readCowTrades } from "@/lib/sources/api/cow";
import { cowTradeCursor } from "@/lib/cow/landing";
import type { CowTokenLabel } from "@/lib/cow/trade";
import type { CowAsOf, CowTrade } from "@/lib/cow/types";

export type CowTradeRead =
  | { kind: "found"; trade: CowTrade; sell: CowTokenLabel; buy: CowTokenLabel; asOf: CowAsOf }
  | { kind: "missing" }
  | { kind: "failed"; status: number };

export const loadCowTrade = cache(async (wallet: string, tradeId: string, readerIp?: string): Promise<CowTradeRead> => {
  const before = cowTradeCursor(tradeId);
  if (!before) return { kind: "missing" };
  try {
    const page = await readCowTrades(wallet, { tokens: [], pair: false, before, limit: 1 }, readerIp);
    const trade = page.trades[0];
    if (!trade || trade.id !== tradeId) return { kind: "missing" };
    const label = (address: string): CowTokenLabel => ({
      address,
      symbol: page.tokens[address]?.symbol ?? null,
      decimals: page.tokens[address]?.decimals ?? null,
    });
    return { kind: "found", trade, sell: label(trade.sellToken), buy: label(trade.buyToken), asOf: page.asOf };
  } catch (e) {
    return { kind: "failed", status: e instanceof CowReadError ? e.status : 500 };
  }
});
