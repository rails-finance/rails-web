// The price strip a pETH account page and its Polaris map page hand the
// wallet heading (H7.2): pETH at the curve's spot price, in ETH, with the
// head read's receipt. Empty where the head read states no spot.

import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { PETH } from "@/lib/polaris/asset-catalog";
import { units } from "@/lib/polaris/peth-ledger";
import { pethHeadProv } from "@/lib/polaris/peth-provenance";

export function pethSpotStrip(spotRaw: bigint | null, headBlock: string | null): LatestPriceAsset[] {
  const spot = spotRaw != null ? units(spotRaw) : null;
  return spot != null && spot > 0
    ? [
        {
          symbol: PETH.symbol,
          address: PETH.address,
          price: spot,
          unit: "ETH",
          label: `${PETH.symbol} at spot`,
          triggerLabel: PETH.symbol,
          info: pethHeadProv("spot", headBlock),
        },
      ]
    : [];
}
