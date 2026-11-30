// The Size panel's source line (chain truth charter S3: a USD figure names its
// price source and block). The listing's USD ranges are valued on the server
// at each market's latest indexed polaris_oracle_at_block row; this names that
// row's block, once when both markets share it, per market when they differ,
// and names a market with no row, whose CDPs a range leaves out. While the
// board read finds the XAU/USD medianiser on its fallback and the GOLDp row's
// gold price is that fallback figure, it says so (ui-jobs 921).

import { POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import type { PolarisUsdValuation } from "@/lib/sources/api/polaris-positions";
import { POLARIS_XAU_NO_LIVE } from "@/lib/polaris/price-notes";

const n = (v: number) => v.toLocaleString("en-US");

/** The board read's gold price and its fallback flag. */
export interface PolarisXauAtHead {
  usd: number | null;
  fallback: boolean | null | undefined;
}

/** Null until the valuation has been read. */
export function polarisUsdSourceNote(usd: PolarisUsdValuation | null, xau?: PolarisXauAtHead | null): string | null {
  if (!usd) return null;
  const symbol = (m: keyof typeof POLARIS_MARKET_CONFIG) => POLARIS_MARKET_CONFIG[m].stable.symbol;
  const blocks = [...new Set(usd.prices.map((p) => p.block))];
  let line: string;
  if (usd.prices.length === 0) line = "No Polaris oracle price is indexed yet.";
  else if (blocks.length === 1) line = `At the Polaris oracle, block ${n(blocks[0])}.`;
  else line = `At the Polaris oracle: ${usd.prices.map((p) => `${symbol(p.market)} block ${n(p.block)}`).join(", ")}.`;
  for (const m of usd.unpricedMarkets) {
    if (usd.prices.length > 0) line += ` ${symbol(m)} has no price yet, so a range leaves its positions out.`;
  }
  const gold = usd.prices.find((p) => p.market === "goldp");
  if (
    xau?.fallback === true &&
    xau.usd != null &&
    gold &&
    Math.abs(gold.debtUnitUsd - xau.usd) <= 1e-9 * Math.abs(xau.usd)
  )
    line += ` GOLDp is valued at the price the XAU/USD medianiser serves now as its fallback (lastGoodPrice): ${POLARIS_XAU_NO_LIVE}.`;
  return line;
}
