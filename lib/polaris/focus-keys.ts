// A Polaris market's keys under Focus (ui-jobs 557): its stablecoin and pETH,
// the collateral both markets share.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { assetKey } from "@/lib/shared/asset-family";
import { PETH, POLARIS_CHAIN_ID, POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";

export const polarisMarketKeys = (d: PolarisDeployment, m: PolarisMarket): string[] => [
  assetKey(POLARIS_CHAIN_ID, d.contracts.markets[m].stable),
  assetKey(POLARIS_CHAIN_ID, d.contracts.tokens.peth),
];
