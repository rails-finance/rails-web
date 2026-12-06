// Morpho's bundler contracts, the callers Morpho's event card, Lifetime flows,
// "who acted" line, event prose and Base folders read as the owner
// (lib/shared/external-actor.ts `AdapterRule`), each on the actions where its
// source binds onBehalf to the account that started the bundle. rails-server's
// rail map clears the same callers from its delegate marks
// (services/morpho-rail.ts KNOWN_ADAPTERS, `isFootpath`). A row is judged
// against its own chain's set. Only contracts that call Morpho Blue as
// `caller` count: Bundler3's adapters, not Bundler3; BlueBundlesV1, not the
// Vault or Midnight bundles.
// Relative imports only, so the unit tests read it.
//
// MORPHO_ADDRESSES, in the comments below: Morpho's addresses page, Bundles
// table, https://docs.morpho.org/get-started/resources/addresses/ (read
// 6 Dec 2026; the page states no date).

import type { AdapterRule, BundlerAdapter } from "../shared/external-actor";

/** BlueBundlesV1 calls Blue on behalf of msg.sender, the account that called
 *  it, on every action:
 *  https://github.com/morpho-org/bundles/blob/ba58e7a57a773a145218192ba30ac3ab6142b527/src/blue/BlueBundlesV1.sol
 *  - L83 `IMorpho(BLUE).supplyCollateral(marketParams, collateralAssets, msg.sender, "")`
 *  - L153 `IMorpho(BLUE).repay(marketParams, repayAssets, repayShares, msg.sender, "")`
 *  - L157 `IMorpho(BLUE).withdrawCollateral(marketParams, collateralAssets, msg.sender, msg.sender)`
 *  - L199 `IMorpho(BLUE).supply(marketParams, toSupply, 0, msg.sender, "")`
 *  - borrow (L116) and withdraw (L261) take `sender`, passed msg.sender at
 *    L96 and L231. */
const BLUE_BUNDLES: BundlerAdapter = { name: "BlueBundlesV1", actions: "all" };

/** A Bundler3 adapter or a v1 bundler: borrow, withdraw and
 *  withdrawCollateral are on behalf of `initiator()`; supply, supplyCollateral
 *  and repay take a free onBehalf.
 *  - GeneralAdapter1, which EthereumGeneralAdapter1 inherits:
 *    https://github.com/morpho-org/bundler3/blob/b4014349e3527f44ceaab697b26e29f2b11457f3/src/adapters/GeneralAdapter1.sol
 *    initiator() at L248, L316, L334; free at L199, L227, L288.
 *  - MorphoBundler v1.0.0 (EthereumBundler, and AaveV3MigrationBundler through
 *    src/migration/MigrationBundler.sol):
 *    https://github.com/morpho-org/morpho-blue-bundlers/blob/9c4f31311cc5a366d6bc27417bb76ee2d7d0b717/src/MorphoBundler.sol (tag v1.0.0)
 *    initiator() at L153, L212, L228; free at L103, L131, L187.
 *  - MorphoBundler v1.2.0 (EthereumBundlerV2):
 *    https://github.com/morpho-org/morpho-blue-bundlers/blob/97ecc8b05b6a5ea8693668c24b946347d2847e4c/src/MorphoBundler.sol (tag v1.2.0)
 *    initiator() at L154, L213, L229; free at L104, L132, L188. */
const initiatorBound = (name: string): BundlerAdapter => ({
  name,
  actions: new Set(["borrow", "withdraw", "withdraw_collateral"]),
});

const BY_CHAIN: Readonly<Record<number, AdapterRule>> = {
  // Ethereum: rails-server KNOWN_ADAPTERS. MORPHO_ADDRESSES confirms
  // BlueBundlesV1; it lists none of the other four.
  1: {
    "0x4a6c312ec70e8747a587ee860a0353cd42be0ae0": initiatorBound("EthereumGeneralAdapter1"),
    "0x98ccb155e86bb478d514a827d16f58c6912f9bdc": initiatorBound("AaveV3MigrationBundler"),
    "0x38b0c12ab81976e9417d4ebfe2a34db6df22e6ad": BLUE_BUNDLES,
    "0x4095f064b8d3c3548a3bebfd0bbfd04750e30077": initiatorBound("EthereumBundlerV2"),
    "0xa7995f71aa11525db02fc2473c37dee5dbf55107": initiatorBound("EthereumBundlerV1"),
  },
  // Base: GeneralAdapter1 from known-infrastructure (Morpho's addresses page
  // when it listed Bundler3, which it no longer does); BlueBundlesV1 from
  // MORPHO_ADDRESSES.
  8453: {
    "0xb98c948cfa24072e58935bc004a8a7b376ae746a": initiatorBound("GeneralAdapter1"),
    "0x4d28d900e381ece4b351302f1abe588496793a2b": BLUE_BUNDLES,
  },
  // Arbitrum, Optimism and Arc: BlueBundlesV1 from MORPHO_ADDRESSES. Their
  // Bundler3 adapters are not recorded: Morpho's docs no longer list Bundler3
  // addresses ("Bundler3 (deprecated)"), and github.com/morpho-org/bundler3
  // (archived, main b4014349) keeps no deployment file.
  42161: { "0x30a388a64b99192702a83d2ca9b95d79702afbf2": BLUE_BUNDLES },
  10: { "0x317ca3534f8cf92accb4b4366f48017e596bc34a": BLUE_BUNDLES },
  5042: { "0x3c4bae2a2ef708ddaae40a0b66623afe44ef4a7f": BLUE_BUNDLES },
};

/** Morpho's adapter rule on one chain; undefined on a chain with no set. */
export function morphoAdapterRule(chainId: number | null | undefined): AdapterRule | undefined {
  return chainId == null ? undefined : BY_CHAIN[chainId];
}
