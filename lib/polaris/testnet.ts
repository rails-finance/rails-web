// The one switch that opens the new Polaris testnet (rails-ops
// briefs/polaris-new-testnet.md). While it is null, `/sepolia/polaris-testnet`
// answers 404 and nothing on the site names it. Filled, it opens the pages, the
// roster entry, the wallet's rows and the redirects together, and takes the
// August testnet off the lists.
//
// Its addresses come from Polaris's own published list, written out below:
// next.config.ts loads this file, so it imports types alone.

import type { PolarisContracts } from "@/lib/polaris/contracts";

export interface PublishedTestnet {
  /** The `polaris_deployments` id rails-server serves it under. */
  apiId: string;
  contracts: PolarisContracts;
}

export const PUBLISHED_TESTNET = null as PublishedTestnet | null;

export const POLARIS_TESTNET_OPEN = PUBLISHED_TESTNET != null;

export const POLARIS_TESTNET_PATH = "/sepolia/polaris-testnet";
