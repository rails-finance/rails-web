// The CoW trade page's read (ui-jobs 988), on the server: the trades route
// from just past the trade (`before=<id+1>&limit=1`), so the page's first row
// is the trade, and the tokens the answer names; beside it the rail route's
// `?trade=<id>`, the trade's place among the wallet's trades (the page's one
// place read, the page's alone). One read per request, shared by the page, its metadata, its
// image and its Markdown route. A failed place read leaves the page unplaced.

import { cache } from "react";
import { CowReadError, readCowRail, readCowTrades } from "@/lib/sources/api/cow";
import { cowTradeCursor } from "@/lib/cow/landing";
import { cowLogSellToken, cowTokenLabel, type CowTokenLabel } from "@/lib/cow/trade";
import type { CowTradePlace } from "@/lib/cow/explorer";
import type { CowAsOf, CowTrade } from "@/lib/cow/types";

export type CowTradeRead =
  | {
      kind: "found";
      trade: CowTrade;
      sell: CowTokenLabel;
      buy: CowTokenLabel;
      asOf: CowAsOf;
      place: CowTradePlace | null;
    }
  | { kind: "missing" }
  | { kind: "failed"; status: number };

/** `withPlace`: the page reads the trade's place too; its image and Markdown route do not. */
export const loadCowTrade = cache(
  async (wallet: string, tradeId: string, readerIp?: string, withPlace = false): Promise<CowTradeRead> => {
    const before = cowTradeCursor(tradeId);
    if (!before) return { kind: "missing" };
    const placeRead = withPlace
      ? readCowRail(wallet, { trade: tradeId }, readerIp)
          .then((r) => r.trade ?? null)
          .catch(() => null)
      : Promise.resolve(null);
    try {
      const page = await readCowTrades(wallet, { tokens: [], pair: false, before, limit: 1 }, readerIp);
      const trade = page.trades[0];
      if (!trade || trade.id !== tradeId) return { kind: "missing" };
      const p = await placeRead;
      const place: CowTradePlace | null = p ? { n: p.n, of: p.of, older: p.older, newer: p.newer } : null;
      return {
        kind: "found",
        trade,
        sell: cowTokenLabel(cowLogSellToken(trade), page.tokens),
        buy: cowTokenLabel(trade.buyToken, page.tokens),
        asOf: page.asOf,
        place,
      };
    } catch (e) {
      return { kind: "failed", status: e instanceof CowReadError ? e.status : 500 };
    }
  },
);
