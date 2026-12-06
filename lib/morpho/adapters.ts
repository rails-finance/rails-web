// Morpho's bundler contracts, the callers Morpho's event card, Lifetime flows
// and "who acted" line read as the owner (lib/shared/external-actor.ts
// `ownerRoutedCaller`). rails-server's rail map clears the same callers from
// its delegate marks (services/morpho-rail.ts KNOWN_ADAPTERS, `isFootpath`).
// One flat set: each address is deployed on one chain, named below.
// Relative imports only, so the unit tests read it.

import type { BundlerAdapters } from "../shared/external-actor";

export const MORPHO_ADAPTERS: BundlerAdapters = {
  // Ethereum: rails-server KNOWN_ADAPTERS.
  "0x4a6c312ec70e8747a587ee860a0353cd42be0ae0": "EthereumGeneralAdapter1",
  "0x98ccb155e86bb478d514a827d16f58c6912f9bdc": "AaveV3MigrationBundler",
  "0x38b0c12ab81976e9417d4ebfe2a34db6df22e6ad": "BlueBundlesV1",
  "0x4095f064b8d3c3548a3bebfd0bbfd04750e30077": "EthereumBundlerV2",
  "0xa7995f71aa11525db02fc2473c37dee5dbf55107": "EthereumBundlerV1",
  // Base: known-infrastructure's GeneralAdapter1, from Morpho's addresses page.
  "0xb98c948cfa24072e58935bc004a8a7b376ae746a": "GeneralAdapter1",
  // Arbitrum, Optimism and Arc: none recorded yet.
};
