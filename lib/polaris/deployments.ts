// The Polaris testnets this site serves, one record each: what the api calls
// it, where its pages stand and the contracts they read. A route names its
// record and hands it on; nothing reads "the" deployment from a constant
// (rails-ops briefs/polaris-new-testnet.md, W1).

import type { ProtocolLifecycle } from "@/lib/shared/lifecycle";
import {
  POLARIS_CORE,
  POLARIS_MARKET_CONFIG,
  type PolarisMarket,
  type PolarisMarketConfig,
} from "@/lib/polaris/asset-catalog";

export interface PolarisDeployment {
  /** The `polaris_deployments` id: the `deployment` every api call names. */
  apiId: string;
  /** Where its pages stand. */
  basePath: string;
  /** What Polaris said of it, where it closed. */
  lifecycle?: ProtocolLifecycle;
  /** The daily price store's series of each market's pETH price. */
  dailyPrices: Record<PolarisMarket, string>;
  contracts: {
    core: Record<keyof typeof POLARIS_CORE, string>;
    markets: Record<PolarisMarket, PolarisMarketConfig>;
  };
}

/** The testnet of August 2026. It closed on 16 Nov 2026 (ui-jobs 621):
 *  Polaris's notice, and its testnet app's banner read that day. The contracts
 *  kept answering on Sepolia (block 12,150,116, 21:56 UTC), so the state rests
 *  on the notice. */
export const POLARIS_2026_08: PolarisDeployment = {
  apiId: "sepolia-2026-08",
  basePath: "/sepolia/polaris",
  lifecycle: {
    state: "closed",
    word: "Testnet closed",
    at: 1_794_787_200,
    lead: "Polaris closed this testnet on",
    rest: ". Its positions don't carry over to the new one; their history stays here.",
    source: {
      by: "Polaris",
      quote:
        "This testnet will be discontinued on Monday 16 November. It will redeploy shortly after. Balances, positions and locks will not carry over.",
      href: "https://testnet.polaris.finance",
      reads:
        "This testnet has been retired, thanks to everyone for testing. A new version with protocol updates is coming soon. Balances, positions and locks won't carry over to the new deployment.",
      readOn: "16 Nov 2026",
    },
  },
  dailyPrices: { usdp: "polaris:usdp", goldp: "polaris:goldp" },
  contracts: { core: POLARIS_CORE, markets: POLARIS_MARKET_CONFIG },
};

/** The testnet that replaces it, whose pages stand at
 *  `/sepolia/polaris-testnet`. Null until Polaris publishes its contracts: its
 *  pages answer 404 and the site's routes refuse its id. */
export const POLARIS_TESTNET: PolarisDeployment | null = null;

/** The testnets with a record. */
export const POLARIS_DEPLOYMENTS: readonly PolarisDeployment[] = [POLARIS_2026_08, POLARIS_TESTNET].filter(
  (d): d is PolarisDeployment => d != null,
);

/** The record an api id names, or null. */
export const polarisDeploymentById = (apiId: string | null | undefined): PolarisDeployment | null =>
  POLARIS_DEPLOYMENTS.find((d) => d.apiId === apiId) ?? null;
