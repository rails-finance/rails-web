// The pages that draw the provenance inspector and do not switch it on: each
// route off lib/shared/prov-preference-routes.ts, with its reason. No receipt
// on these pages can be opened. `npm run check:inspector` fails on a page that
// draws the inspector and is on neither list, so a new page picks one.
//
// Pure: no imports.

/** Not yet read for figures without a receipt, which a route needs to join
 *  (prov-preference-routes.ts). */
const UNSWEPT = "not yet swept for figures without a receipt";
/** Waits for the new position pages. */
const HELD = "the pool and staking pages wait until the new position pages are live";
/** Polaris's pages stay as they are (rails-ops decision 0074). */
const FROZEN = "Polaris is frozen";

export const PROV_PREFERENCE_OFF: Readonly<Record<string, string>> = {
  "/arbitrum/compound-v3/map/[address]": UNSWEPT,
  "/arbitrum/ipor-fusion/vaults": UNSWEPT,
  "/arbitrum/ipor-fusion/vaults/[vault]": UNSWEPT,
  "/arbitrum/ipor-fusion/vaults/info": UNSWEPT,
  "/base/aave-v3/assets/[token]": UNSWEPT,
  "/base/aave-v4/map/[address]": UNSWEPT,
  "/base/basedollar/assets/[token]": UNSWEPT,
  "/base/compound-v3/assets/[token]": UNSWEPT,
  "/base/compound-v3/map/[address]": UNSWEPT,
  "/base/ipor-fusion/vaults": UNSWEPT,
  "/base/ipor-fusion/vaults/[vault]": UNSWEPT,
  "/base/ipor-fusion/vaults/info": UNSWEPT,
  "/base/moonwell/assets/[token]": UNSWEPT,
  "/base/morpho/assets/[token]": UNSWEPT,
  "/base/seamless/assets/[token]": UNSWEPT,
  "/ethereum/aave-v3/assets/[token]": UNSWEPT,
  "/ethereum/aave-v3/cow-swaps": UNSWEPT,
  "/ethereum/aave-v3/map": UNSWEPT,
  "/ethereum/aave-v3/map/[address]": UNSWEPT,
  "/ethereum/aave-v3/vaults/info": UNSWEPT,
  "/ethereum/aave-v4/assets/[token]": UNSWEPT,
  "/ethereum/aave-v4/cow-swaps": UNSWEPT,
  "/ethereum/aave-v4/map/[address]": UNSWEPT,
  "/ethereum/asymmetry/assets/[token]": UNSWEPT,
  "/ethereum/compound-v2/assets/[token]": UNSWEPT,
  "/ethereum/compound-v3/assets/[token]": UNSWEPT,
  "/ethereum/compound-v3/map/[address]": UNSWEPT,
  "/ethereum/cow/[wallet]/event/[eventId]": UNSWEPT,
  "/ethereum/cow/map/[address]": UNSWEPT,
  "/ethereum/dolomite/assets/[token]": UNSWEPT,
  "/ethereum/ebisu/assets/[token]": UNSWEPT,
  "/ethereum/frankencoin/assets/[token]": UNSWEPT,
  "/ethereum/fx/assets/[token]": UNSWEPT,
  "/ethereum/ipor-fusion/vaults": UNSWEPT,
  "/ethereum/ipor-fusion/vaults/[vault]": UNSWEPT,
  "/ethereum/ipor-fusion/vaults/info": UNSWEPT,
  "/ethereum/lido-lend/assets/[token]": UNSWEPT,
  "/ethereum/lido-lend/info": UNSWEPT,
  "/ethereum/lido-lend/map/[address]": UNSWEPT,
  "/ethereum/lido-lend/markets/[marketId]": UNSWEPT,
  "/ethereum/lido/[wallet]/event/[eventId]": UNSWEPT,
  "/ethereum/liquity-v1/assets/[token]": UNSWEPT,
  "/ethereum/liquity-v1/stability-pool/[wallet]": HELD,
  "/ethereum/liquity-v1/stability-pool/[wallet]/event/[eventId]": HELD,
  "/ethereum/liquity-v1/staking/[wallet]": HELD,
  "/ethereum/liquity-v1/staking/[wallet]/event/[eventId]": HELD,
  "/ethereum/liquity-v2/assets/[token]": UNSWEPT,
  "/ethereum/liquity-v2/map": UNSWEPT,
  "/ethereum/liquity-v2/map/[address]": UNSWEPT,
  "/ethereum/liquity-v2/redeemer/[address]": UNSWEPT,
  "/ethereum/llamalend/assets/[token]": UNSWEPT,
  "/ethereum/makerdao/assets/[token]": UNSWEPT,
  "/ethereum/maple/assets/[token]": UNSWEPT,
  "/ethereum/moonwell/assets/[token]": UNSWEPT,
  "/ethereum/morpho/assets/[token]": UNSWEPT,
  "/ethereum/morpho/map/[address]": UNSWEPT,
  "/ethereum/pendle/assets/[token]": UNSWEPT,
  "/ethereum/spark/assets/[token]": UNSWEPT,
  "/ethereum/spark/map/[address]": UNSWEPT,
  "/ethereum/vaults/sbold": UNSWEPT,
  "/ethereum/vaults/sbold/[holder]": UNSWEPT,
  "/ethereum/yearn/assets/[token]": UNSWEPT,
  "/ethereum/yearn/vaults/info": UNSWEPT,
  "/sepolia/polaris/map/[address]": FROZEN,
  "/sepolia/polaris/peth/[address]": FROZEN,
  "/sepolia/polaris/peth/[address]/event/[eventId]": FROZEN,
};
