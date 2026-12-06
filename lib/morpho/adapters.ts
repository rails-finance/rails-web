// Morpho's bundler contracts, the callers Morpho's event card, Lifetime flows,
// "who acted" line, event prose and Base folders read as the owner
// (lib/shared/external-actor.ts `AdapterRule`). rails-server's rail map clears
// the same callers from its delegate marks (services/morpho-rail.ts
// KNOWN_ADAPTERS, `isFootpath`). A row is judged against its own chain's set.
// Only contracts that call Morpho Blue as `caller` count: Bundler3's adapters,
// not Bundler3; BlueBundlesV1, not the Vault or Midnight bundles.
// Relative imports only, so the unit tests read it.
//
// Beside each entry, how its source sets onBehalf on Morpho Blue:
// "initiator" = bound to the account that started the bundle; "free" = an
// argument the bundle names.
//
// MORPHO_ADDRESSES, in the comments below: Morpho's addresses page, Bundles
// table, https://docs.morpho.org/get-started/resources/addresses/ (read
// 6 Dec 2026; the page states no date).
//
// Sources read on GitHub:
// - BlueBundlesV1: https://github.com/morpho-org/bundles/blob/ba58e7a57a773a145218192ba30ac3ab6142b527/src/blue/BlueBundlesV1.sol
//   Every Blue call is on behalf of msg.sender, the account that called it.
// - GeneralAdapter1 (EthereumGeneralAdapter1 inherits it): https://github.com/morpho-org/bundler3/blob/b4014349e3527f44ceaab697b26e29f2b11457f3/src/adapters/GeneralAdapter1.sol
//   borrow, withdraw, withdrawCollateral: initiator(); supply,
//   supplyCollateral, repay: free onBehalf.
// - EthereumBundlerV1 and AaveV3MigrationBundler, through MorphoBundler: https://github.com/morpho-org/morpho-blue-bundlers/blob/v1.0.0/src/MorphoBundler.sol
// - EthereumBundlerV2, through MorphoBundler: https://github.com/morpho-org/morpho-blue-bundlers/blob/v1.2.0/src/MorphoBundler.sol
//   Both tags: borrow, withdraw, withdrawCollateral: initiator(); supply,
//   supplyCollateral, repay: free onBehalf.

import type { AdapterRule, BundlerAdapters } from "../shared/external-actor";

const BY_CHAIN: Readonly<Record<number, BundlerAdapters>> = {
  // Ethereum: rails-server KNOWN_ADAPTERS. MORPHO_ADDRESSES confirms
  // BlueBundlesV1; it lists none of the other four.
  1: {
    "0x4a6c312ec70e8747a587ee860a0353cd42be0ae0": "EthereumGeneralAdapter1", // initiator / free, as GeneralAdapter1
    "0x98ccb155e86bb478d514a827d16f58c6912f9bdc": "AaveV3MigrationBundler", // initiator / free, MorphoBundler v1.0.0
    "0x38b0c12ab81976e9417d4ebfe2a34db6df22e6ad": "BlueBundlesV1", // msg.sender on every action
    "0x4095f064b8d3c3548a3bebfd0bbfd04750e30077": "EthereumBundlerV2", // initiator / free, MorphoBundler v1.2.0
    "0xa7995f71aa11525db02fc2473c37dee5dbf55107": "EthereumBundlerV1", // initiator / free, MorphoBundler v1.0.0
  },
  // Base: GeneralAdapter1 from known-infrastructure (Morpho's addresses page
  // when it listed Bundler3, which it no longer does); BlueBundlesV1 from
  // MORPHO_ADDRESSES.
  8453: {
    "0xb98c948cfa24072e58935bc004a8a7b376ae746a": "GeneralAdapter1", // initiator / free
    "0x4d28d900e381ece4b351302f1abe588496793a2b": "BlueBundlesV1", // msg.sender on every action
  },
  // Arbitrum, Optimism and Arc: BlueBundlesV1 from MORPHO_ADDRESSES. Their
  // Bundler3 adapters are not recorded: Morpho's docs no longer list Bundler3
  // addresses ("Bundler3 (deprecated)"), and github.com/morpho-org/bundler3
  // (archived, main b4014349) keeps no deployment file.
  42161: { "0x30a388a64b99192702a83d2ca9b95d79702afbf2": "BlueBundlesV1" },
  10: { "0x317ca3534f8cf92accb4b4366f48017e596bc34a": "BlueBundlesV1" },
  5042: { "0x3c4bae2a2ef708ddaae40a0b66623afe44ef4a7f": "BlueBundlesV1" },
};

/** The row actions the rule covers; undefined covers every action. Scoping it
 *  to the actions every adapter binds to the initiator is this one line:
 *  `new Set(["borrow", "withdraw", "withdraw_collateral"])`. */
const MORPHO_ADAPTER_ACTIONS: ReadonlySet<string> | undefined = undefined;

const RULES: Readonly<Record<number, AdapterRule>> = Object.fromEntries(
  Object.entries(BY_CHAIN).map(([chain, adapters]) => [
    chain,
    MORPHO_ADAPTER_ACTIONS ? { adapters, actions: MORPHO_ADAPTER_ACTIONS } : { adapters },
  ]),
);

/** Morpho's adapter rule on one chain; undefined on a chain with no set. */
export function morphoAdapterRule(chainId: number | null | undefined): AdapterRule | undefined {
  return chainId == null ? undefined : RULES[chainId];
}
