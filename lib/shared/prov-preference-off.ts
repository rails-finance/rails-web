// The pages that draw the provenance inspector and do not switch it on: each
// route off lib/shared/prov-preference-routes.ts, with its reason. No receipt
// on these pages can be opened. `npm run check:inspector` fails on a page that
// draws the inspector and is on neither list, so a new page picks one.
//
// Pure: no imports.

/** Not yet read for figures without a receipt, which a route needs to join
 *  (prov-preference-routes.ts). */
const UNSWEPT = "not yet swept for figures without a receipt";
/** Every one redirects while FULL_MAPS_ON (position-maps.ts) is false; turning it
 *  on fails scripts/test/prov-preference-routes.test.mjs until they are swept. */
export const MAPS_HELD = "the full-screen maps are off";
/** Waits for the new position pages. */
const HELD = "the pool and staking pages wait until the new position pages are live";
/** Polaris's pages stay as they are (rails-ops decision 0074). */
const FROZEN = "Polaris is frozen";

export const PROV_PREFERENCE_OFF: Readonly<Record<string, string>> = {
  "/arbitrum/compound-v3/map/[address]": MAPS_HELD,
  "/arbitrum/ipor-fusion/vaults": UNSWEPT,
  "/arbitrum/ipor-fusion/vaults/[vault]": UNSWEPT,
  "/arbitrum/ipor-fusion/vaults/info": UNSWEPT,
  "/base/aave-v3/assets/[token]": UNSWEPT,
  "/base/aave-v4/map/[address]": MAPS_HELD,
  "/base/basedollar/assets/[token]": UNSWEPT,
  "/base/compound-v3/assets/[token]": UNSWEPT,
  "/base/compound-v3/map/[address]": MAPS_HELD,
  "/base/ipor-fusion/vaults": UNSWEPT,
  "/base/ipor-fusion/vaults/[vault]": UNSWEPT,
  "/base/ipor-fusion/vaults/info": UNSWEPT,
  "/base/moonwell/assets/[token]": UNSWEPT,
  "/base/morpho/assets/[token]": UNSWEPT,
  "/base/seamless/assets/[token]": UNSWEPT,
  "/ethereum/aave-v3/cow-swaps": UNSWEPT,
  "/ethereum/aave-v3/map": MAPS_HELD,
  "/ethereum/aave-v3/map/[address]": MAPS_HELD,
  "/ethereum/aave-v3/vaults/info": UNSWEPT,
  "/ethereum/aave-v4/cow-swaps": UNSWEPT,
  "/ethereum/aave-v4/map/[address]": MAPS_HELD,
  "/ethereum/compound-v3/map/[address]": MAPS_HELD,
  "/ethereum/cow/[wallet]/event/[eventId]": UNSWEPT,
  "/ethereum/cow/map/[address]": MAPS_HELD,
  "/ethereum/ipor-fusion/vaults": UNSWEPT,
  "/ethereum/ipor-fusion/vaults/[vault]": UNSWEPT,
  "/ethereum/lido/[wallet]/event/[eventId]": UNSWEPT,
  "/ethereum/liquity-v1/stability-pool/[wallet]": HELD,
  "/ethereum/liquity-v1/stability-pool/[wallet]/event/[eventId]": HELD,
  "/ethereum/liquity-v1/staking/[wallet]": HELD,
  "/ethereum/liquity-v1/staking/[wallet]/event/[eventId]": HELD,
  "/ethereum/liquity-v2/map": MAPS_HELD,
  "/ethereum/liquity-v2/map/[address]": MAPS_HELD,
  "/ethereum/liquity-v2/redeemer/[address]": UNSWEPT,
  "/ethereum/morpho/map/[address]": MAPS_HELD,
  "/ethereum/spark/map/[address]": MAPS_HELD,
  "/ethereum/vaults/sbold": UNSWEPT,
  "/ethereum/vaults/sbold/[holder]": UNSWEPT,
  "/ethereum/yearn/vaults/info": UNSWEPT,
  "/sepolia/polaris/map/[address]": FROZEN,
  "/sepolia/polaris/peth/[address]": FROZEN,
  "/sepolia/polaris/peth/[address]/event/[eventId]": FROZEN,
};
