// The Polaris testnets this site serves, one record each: what the api calls
// it, where its pages stand and the contracts they read. A route names its
// record and hands it on; nothing reads "the" deployment from a constant
// (rails-ops briefs/polaris-new-testnet.md, W1).

import type { ProtocolLifecycle } from "@/lib/shared/lifecycle";
import type { PolarisMarket } from "@/lib/polaris/asset-catalog";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { POLARIS_TESTNET_PATH, PUBLISHED_TESTNET } from "@/lib/polaris/testnet";
import { AUGUST_CONTRACTS, type PolarisContracts } from "@/lib/polaris/contracts";

export interface PolarisDeployment {
  /** The `polaris_deployments` id: the `deployment` every api call names. */
  apiId: string;
  /** Where its pages stand. */
  basePath: string;
  /** Its roster entry's session, which the wallet's rows and links file its
   *  positions under too. */
  session: Extract<SessionProtocol, "polaris" | "polaris-testnet">;
  /** What Polaris said of it, where it closed. */
  lifecycle?: ProtocolLifecycle;
  /** The daily price store's series of each market's pETH price. */
  dailyPrices: Record<PolarisMarket, string>;
  contracts: PolarisContracts;
}

/** The testnet of August 2026. It closed on 16 Nov 2026 (ui-jobs 621):
 *  Polaris's notice, and its testnet app's banner read that day. The contracts
 *  kept answering on Sepolia (block 12,150,116, 21:56 UTC), so the state rests
 *  on the notice. */
export const POLARIS_2026_08: PolarisDeployment = {
  apiId: "sepolia-2026-08",
  basePath: "/sepolia/polaris",
  session: "polaris",
  lifecycle: {
    state: "closed",
    word: "Testnet closed",
    at: 1_794_787_200,
    lead: "Polaris closed this testnet on",
    rest: ". Its positions don't carry over to the new one; their history stays here.",
    next: PUBLISHED_TESTNET ? { href: POLARIS_TESTNET_PATH, text: "Open the new testnet" } : undefined,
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
  contracts: AUGUST_CONTRACTS,
};

/** The testnet that replaces it. Null until lib/polaris/testnet.ts holds its
 *  addresses: its pages answer 404 and the site's routes refuse its id. */
export const POLARIS_TESTNET: PolarisDeployment | null = PUBLISHED_TESTNET && {
  ...PUBLISHED_TESTNET,
  basePath: POLARIS_TESTNET_PATH,
  session: "polaris-testnet",
  dailyPrices: {
    usdp: `polaris:${PUBLISHED_TESTNET.apiId}:usdp`,
    goldp: `polaris:${PUBLISHED_TESTNET.apiId}:goldp`,
  },
};

/** The testnet the site lists, and the one the wallet page reads. */
export const POLARIS_LISTED: PolarisDeployment = POLARIS_TESTNET ?? POLARIS_2026_08;

/** The testnets with a record. */
export const POLARIS_DEPLOYMENTS: readonly PolarisDeployment[] = [POLARIS_2026_08, POLARIS_TESTNET].filter(
  (d): d is PolarisDeployment => d != null,
);

/** The record an api id names, or null. */
export const polarisDeploymentById = (apiId: string | null | undefined): PolarisDeployment | null =>
  POLARIS_DEPLOYMENTS.find((d) => d.apiId === apiId) ?? null;
