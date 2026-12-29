// The browser entry market-total.test.mjs bundles: a market's head over its
// reserves, some with no oracle price.
import { createRoot } from "react-dom/client";
import { ProductHeadSection } from "@/components/shared/product/product-head";
import { comptrollerMarketModel } from "@/lib/comptroller/product";
import { cmSummaryValueProv } from "@/lib/comptroller/markets-provenance";
import { COMPTROLLER_FAMILIES, vocabFamily, type ComptrollerFamilyKey } from "@/lib/comptroller/families";
import type { ComptrollerRead } from "@/lib/comptroller/markets";
import { dolomiteMarketModel } from "@/lib/dolomite/product";
import { dolSummaryValueProv } from "@/lib/dolomite/markets-provenance";
import type { DolomiteMarketsResponse } from "@/lib/sources/chain/dolomite-markets";
import { aaveMarketModel } from "@/lib/aave-family/product";
import { aaveMarketConfig } from "@/lib/shared/aave-market-configs";
import { buildAaveMarketView } from "@/lib/shared/aave-market-view";
import type { LeftOut } from "@/lib/shared/left-out";
import { aaveMarketVocab, pricedRow } from "@/lib/shared/aave-market-provenance";

const reserve = (symbol: string, supplied: number, borrowed: number, priceUsd: number | null, i: number) => ({
  address: `0x${String(i + 1).padStart(40, "0")}`,
  symbol,
  decimals: 18,
  supplied,
  borrowed,
  priceUsd,
  lt: 0.8,
  ltv: 0.75,
  supplyApr: 0.01,
  borrowApr: 0.02,
  reserveFactor: 0.1,
  utilization: null,
  supplyCap: null,
  borrowCap: null,
  borrowEnabled: true,
  frozen: false,
  paused: false,
});
type Why = "zero" | "unread";
type Row = [string, number, number, number | null, Why?];
/** An amount null where its read did not answer. */
type PoolRow = [string, number | null, number | null, number | null, Why?];

const comptrollerRead = (family: ComptrollerFamilyKey, rows: PoolRow[]): ComptrollerRead => ({
  family,
  blockNumber: 24_000_000,
  readBy: null,
  oracle: `0x${"a".repeat(40)}`,
  closeFactor: 0.5,
  liquidationIncentive: 1.1,
  failed: false,
  markets: rows.map(([symbol, supplied, borrowed, priceUsd, noPrice], i) => ({
    key: String(i),
    market: `0x${String(i + 1).padStart(40, "0")}`,
    marketSymbol: `c${symbol}`,
    underlying: `0x${String(i + 1).padStart(40, "1")}`,
    symbol,
    decimals: 18,
    identityNote: null,
    supplied,
    borrowed,
    cash: 1,
    reserves: 0,
    priceUsd,
    noPrice,
    priceHasFeed: true,
    priceFeed: null,
    collateralFactor: 0.7,
    supplyCap: null,
    supplyCapOneUnit: false,
    borrowCap: null,
    borrowCapOneUnit: false,
    mintPaused: false,
    borrowPaused: false,
    supplyApr: 0.01,
    borrowApr: 0.02,
    supplyRatePerPeriodRaw: null,
    borrowRatePerPeriodRaw: null,
    modelPeriodsPerYear: null,
    reserveFactor: 0.1,
    irm: null,
    rateModel: null,
    deprecatedSince: null,
  })),
});

const usd = (n: number | null, price: number | null) => (n != null && price != null ? n * price : null);
const dolomiteData = (rows: PoolRow[]) =>
  ({
    blockNumber: 24_000_000,
    markets: rows.map(([symbol, supplied, borrowed, priceUsd, noPrice], marketId) => ({
      marketId,
      token: `0x${String(marketId + 1).padStart(40, "0")}`,
      symbol,
      decimals: 18,
      totalSupplyUnderlying: supplied,
      totalBorrowUnderlying: borrowed,
      priceUsd,
      noPrice,
      totalSupplyUsd: usd(supplied, priceUsd),
      totalBorrowUsd: usd(borrowed, priceUsd),
    })),
    risk: { marginRatio: 0.15, liquidationSpread: 0.05, earningsRate: 0.8, overrideSetter: null },
    summary: { total: rows.length, withPremium: 0, closing: 0 },
    chainStale: false,
  }) as unknown as DolomiteMarketsResponse;

(window as unknown as { t: unknown }).t = {
  /** A pool's market page head. The names its receipts are given are `out`. */
  mountPool(family: "dolomite" | ComptrollerFamilyKey, rows: PoolRow[], out: LeftOut[]) {
    const model =
      family === "dolomite"
        ? dolomiteMarketModel(dolomiteData(rows))
        : comptrollerMarketModel(comptrollerRead(family, rows));
    if (model.state !== "ok") throw new Error(model.state);
    const { head } = model.data;
    const root = document.getElementById("root")!;
    createRoot(root).render(
      <>
        <ProductHeadSection head={head} />
        <div id="explained">{head.explainer?.body}</div>
      </>,
    );
    const at = { blockNumber: 24_000_000 };
    return {
      markdown: head.tools?.exports?.markdown?.build(),
      tips: head.figures.map((f) => f.tip ?? ""),
      receipt: (family === "dolomite"
        ? dolSummaryValueProv("supplied", out, at as never)
        : cmSummaryValueProv(vocabFamily(COMPTROLLER_FAMILIES[family]), at as never, "supplied", out)
      ).summary,
    };
  },
  mount(market: "aave-v3" | "spark" | "aave-v3-base", rows: Row[]) {
    const m = aaveMarketConfig(market);
    const reserves = rows.map(([s, a, b, p, noPrice], i) => ({ ...reserve(s, a, b, p, i), noPrice })) as never[];
    const oracle = `0x${"a".repeat(40)}`;
    const view = buildAaveMarketView(reserves, {
      label: m.marketLabel,
      purpose: m.purpose,
      protocol: m.key,
      blockNumber: 24_000_000,
      pool: oracle,
      oracle,
    });
    const data = { reserves, blockNumber: 24_000_000, pool: oracle, oracle } as never;
    const model = aaveMarketModel(m, { data, loading: false, error: null, readBy: null, view }, false);
    if (model.state !== "ok") throw new Error(model.state);
    createRoot(document.getElementById("root")!).render(<ProductHeadSection head={model.data.head} />);
    const vocab = aaveMarketVocab(m.key, { blockNumber: 24_000_000, pool: oracle, oracle });
    const receipt = (side: "supplied" | "borrowed") =>
      vocab.marketTotalProv(
        side,
        view.rows.map((r) => pricedRow(r, r[side])),
      ).summary;
    return {
      markdown: model.data.head.tools?.exports?.markdown?.build(),
      supplied: receipt("supplied"),
      borrowed: receipt("borrowed"),
    };
  },
};
