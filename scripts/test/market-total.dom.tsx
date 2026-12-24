// The browser entry market-total.test.mjs bundles: a market's head over its
// reserves, some with no oracle price.
import { createRoot } from "react-dom/client";
import { ProductHeadSection } from "@/components/shared/product/product-head";
import { aaveMarketModel } from "@/lib/aave-family/product";
import { aaveMarketConfig } from "@/lib/shared/aave-market-configs";
import { buildAaveMarketView } from "@/lib/shared/aave-market-view";
import { aaveMarketVocab } from "@/lib/shared/aave-market-provenance";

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
type Row = [string, number, number, number | null];

(window as unknown as { t: unknown }).t = {
  mount(market: "aave-v3" | "spark" | "aave-v3-base", rows: Row[]) {
    const m = aaveMarketConfig(market);
    const reserves = rows.map(([s, a, b, p], i) => reserve(s, a, b, p, i)) as never[];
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
        view.rows.map((r) => ({ symbol: r.symbol, tokens: r[side], price: r.priceUsd })),
      ).summary;
    return {
      markdown: model.data.head.tools?.exports?.markdown?.build(),
      supplied: receipt("supplied"),
      borrowed: receipt("borrowed"),
    };
  },
};
