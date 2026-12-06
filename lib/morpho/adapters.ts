// Morpho's bundler contracts, the callers Morpho's event card, Lifetime flows
// and "who acted" line read as the owner (lib/shared/external-actor.ts
// `ownerRoutedCaller`). rails-server's rail map clears the same callers from
// its delegate marks (services/morpho-rail.ts KNOWN_ADAPTERS, `isFootpath`).
// One flat set: each address is deployed on one chain, named below. Only
// contracts that call Morpho Blue as `caller` count: Bundler3's adapters, not
// Bundler3; BlueBundlesV1, not the Vault or Midnight bundles.
// Relative imports only, so the unit tests read it.

import type { BundlerAdapters } from "../shared/external-actor";

// MORPHO_ADDRESSES, in the comments below: Morpho's addresses page, Bundles
// table, https://docs.morpho.org/get-started/resources/addresses/ (read
// 6 Dec 2026; the page states no date).

export const MORPHO_ADAPTERS: BundlerAdapters = {
  // Ethereum: rails-server KNOWN_ADAPTERS. MORPHO_ADDRESSES confirms
  // BlueBundlesV1; it lists none of the other four.
  "0x4a6c312ec70e8747a587ee860a0353cd42be0ae0": "EthereumGeneralAdapter1",
  "0x98ccb155e86bb478d514a827d16f58c6912f9bdc": "AaveV3MigrationBundler",
  "0x38b0c12ab81976e9417d4ebfe2a34db6df22e6ad": "BlueBundlesV1",
  "0x4095f064b8d3c3548a3bebfd0bbfd04750e30077": "EthereumBundlerV2",
  "0xa7995f71aa11525db02fc2473c37dee5dbf55107": "EthereumBundlerV1",
  // Base: GeneralAdapter1 from known-infrastructure (Morpho's addresses page
  // when it listed Bundler3, which it no longer does); BlueBundlesV1 from
  // MORPHO_ADDRESSES.
  "0xb98c948cfa24072e58935bc004a8a7b376ae746a": "GeneralAdapter1",
  "0x4d28d900e381ece4b351302f1abe588496793a2b": "BlueBundlesV1",
  // Arbitrum: BlueBundlesV1 from MORPHO_ADDRESSES.
  "0x30a388a64b99192702a83d2ca9b95d79702afbf2": "BlueBundlesV1",
  // Optimism: BlueBundlesV1 from MORPHO_ADDRESSES.
  "0x317ca3534f8cf92accb4b4366f48017e596bc34a": "BlueBundlesV1",
  // Arc: BlueBundlesV1 from MORPHO_ADDRESSES.
  "0x3c4bae2a2ef708ddaae40a0b66623afe44ef4a7f": "BlueBundlesV1",
  // Bundler3's adapters on Arbitrum, Optimism and Arc: none recorded. Morpho's
  // docs no longer list Bundler3 addresses ("Bundler3 (deprecated)"), and
  // github.com/morpho-org/bundler3 (archived, main b4014349) keeps no
  // deployment file.
};
