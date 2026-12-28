// The position pages an event's address opens (rails-ops TO-DO-ui-jobs 1204):
// the position with that event chosen, in place of a page of its own. A family
// joins by its route here, once its page is on the shared layout.
//
// Pure: imports nothing through `@/`, so scripts/test/event-landing.test.mjs
// runs it.

/** The position routes, as scripts/check-shared-pages.mjs names them; its check
 *  holds the two lists to each other. A `[part]` is any one segment, so a route
 *  below one of these (`aave-v3/vaults/…`) is not taken for it. */
export const LANDING_ROUTES: readonly string[] = [
  "ethereum/aave-v3/[wallet]",
  "ethereum/aave-v3/vaults/[vault]/[holder]",
  "ethereum/aave-v4/spoke/[spoke]/[wallet]",
  "ethereum/alchemix/[lineKey]/[tokenId]",
  "ethereum/alchemix/transmuter/[lineKey]/[nftId]",
  "ethereum/alchemix/v2/[lineKey]/[account]",
  "ethereum/asymmetry/[collateralType]/[troveId]",
  "ethereum/asymmetry/stability-pool/[collateralType]/[wallet]",
  "ethereum/compound-v2/[wallet]",
  "ethereum/compound-v3/[market]/[wallet]",
  "ethereum/dolomite/[owner]/[accountNumber]",
  "ethereum/ebisu/[collateralType]/[troveId]",
  "ethereum/ebisu/stability-pool/[collateralType]/[wallet]",
  "ethereum/fluid/[nft]",
  "ethereum/frankencoin/[position]",
  "ethereum/fx/[position]",
  "ethereum/lido-lend/[positionId]",
  "ethereum/lido/[wallet]",
  "ethereum/maple/[wallet]",
  "ethereum/liquity-v1/[wallet]",
  "ethereum/pwn/[wallet]",
  "ethereum/liquity-v1/stability-pool/[wallet]",
  "ethereum/liquity-v1/staking/[wallet]",
  "ethereum/liquity-v2/trove/[collateralType]/[troveId]",
  "ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]",
  "ethereum/llamalend/[controller]/[user]",
  "ethereum/makerdao/[vault]",
  "ethereum/moonwell/[wallet]",
  "ethereum/morpho/[positionId]",
  "ethereum/morpho/vaults/[vault]/[holder]",
  "ethereum/pendle/[wallet]/[market]",
  "ethereum/sky-savings/[holder]",
  "ethereum/spark/[wallet]",
  "ethereum/uniswap-v3/position/[id]",
  "ethereum/uniswap-v4/position/[id]",
  "ethereum/balancer-v3/position/[pool]/[wallet]",
  "ethereum/yearn/vaults/[vault]/[holder]",
  "sepolia/polaris/[market]/[id]",
];

/** Pages at the depth of a position's: Polaris's (two keep their event pages,
 *  and the map has none), and Pendle's markets and assets, which have none. */
const BESIDE = /^\/(sepolia\/polaris\/(peth|reserve-loans|map)|ethereum\/pendle\/(markets|assets))\//;

/** The new Polaris testnet's pages are the August one's at another address. */
const twinOf = (pathname: string) => pathname.replace(/^\/sepolia\/polaris-testnet(?=\/)/, "/sepolia/polaris");

const LANDS = LANDING_ROUTES.map((route) => new RegExp(`^/${route.replace(/\[\w+\]/g, "[^/]+")}(/event/[^/]+)?/?$`));

/** Whether an event's address under this path opens the position's page. The
 *  same for the position's address, which the page takes once another event is
 *  chosen. */
export const eventLands = (pathname: string | null): boolean =>
  pathname != null && !BESIDE.test(twinOf(pathname)) && LANDS.some((route) => route.test(twinOf(pathname)));

/** The meta tag an event's page names its position's title in, for the tab once
 *  the address is the position's (lib/shared/page-metadata.ts). */
export const POSITION_TITLE = "rails:position-title";

/** The event an address names, decoded; null on any other. */
export function eventIdIn(address: string): string | null {
  const id = /\/event\/([^/?#]+)/.exec(address)?.[1];
  if (id == null) return null;
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}
