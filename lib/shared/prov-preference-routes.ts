// The routes the standing provenance inspector arms on arrival (rails-ops
// decision 0062 point 6, ui-jobs 571). A route joins once the dev coverage
// tripwire sweeps it clean: no `data-prov-uncovered`, no unscoped `<Prov>`
// warning. The switch is the one way to arm the inspector (ui-jobs 625), so
// every page that mounts `<ProvInspectorLayer>` is here or, with its reason, in
// lib/shared/prov-preference-off.ts (`npm run check:inspector`). The routes added
// under ui-jobs 625 (event pages and info pages) were swept under ui-jobs 641
// (13 Nov 2026); what that sweep left open is ui-jobs 648-651
// and the infra list's "rails-api answers 502 read_failed for three at-block
// routes". On a route off the list nothing arms: the switch still toggles the
// saved choice (components/nav/profile-menu.tsx; Miles 13 Nov 2026) and the
// header draws no inspector indicator (ui-jobs 651).
//
// Entries are App Router templates without route groups. A `[param]` segment
// matches only where the route served that param (`useParams()`), so a static
// sibling such as `/base/morpho/vaults/info` never matches `[vault]`.
//
// Pure: no imports (scripts/test/prov-preference-routes.test.mjs runs it
// directly and checks every entry against app/).

export const PROV_PREFERENCE_ROUTES: readonly string[] = [
  "/",
  "/vaults",
  "/vaults/compare",
  "/about/provenance",
  "/arbitrum/aave-v3",
  "/arbitrum/aave-v3/[wallet]",
  "/arbitrum/aave-v3/[wallet]/event/[eventId]",
  "/arbitrum/aave-v3/info",
  "/arbitrum/aave-v3/markets",
  "/arbitrum/aave-v3/markets/[asset]",
  "/arbitrum/aave-v3/positions",
  "/arbitrum/balancer-v3",
  "/arbitrum/balancer-v3/[wallet]",
  "/arbitrum/balancer-v3/info",
  "/arbitrum/balancer-v3/position/[pool]/[wallet]",
  "/arbitrum/compound-v3",
  "/arbitrum/compound-v3/[market]",
  "/arbitrum/compound-v3/[market]/[wallet]",
  "/arbitrum/compound-v3/[market]/[wallet]/event/[eventId]",
  "/arbitrum/compound-v3/[market]/event/[eventId]",
  "/arbitrum/compound-v3/info",
  "/arbitrum/compound-v3/markets",
  "/arbitrum/compound-v3/markets/[comet]",
  "/arbitrum/euler-v2/[wallet]",
  "/arbitrum/euler-v2/info",
  "/arbitrum/euler-v2/position/[account]/[vault]",
  "/arbitrum/morpho",
  "/arbitrum/morpho/[wallet]",
  "/arbitrum/morpho/[wallet]/[market]",
  "/arbitrum/morpho/[wallet]/[market]/event/[eventId]",
  "/arbitrum/morpho/info",
  "/arbitrum/morpho/markets",
  "/arbitrum/morpho/markets/[loanToken]",
  "/arbitrum/morpho/markets/[loanToken]/[marketId]",
  "/arbitrum/pancakeswap-v3/info",
  "/arbitrum/pancakeswap-v3/position/[id]",
  "/arbitrum/uniswap-v3/info",
  "/arbitrum/uniswap-v3/position/[id]",
  "/arbitrum/uniswap-v4/info",
  "/arbitrum/uniswap-v4/position/[id]",
  "/base/aave-v3",
  "/base/aave-v3/[wallet]",
  "/base/aave-v3/[wallet]/event/[eventId]",
  "/base/aave-v3/info",
  "/base/aave-v3/markets",
  "/base/aave-v3/markets/[asset]",
  "/base/aave-v4/hubs",
  "/base/aave-v4/info",
  "/base/aave-v4/markets",
  "/base/aave-v4/markets/[spoke]",
  "/base/aave-v4/markets/[spoke]/[asset]",
  "/base/aave-v4/spoke/[spoke]/[wallet]",
  "/base/aave-v4/spoke/[spoke]/[wallet]/event/[eventId]",
  "/base/aerodrome/info",
  "/base/aerodrome/position/[deployment]/[id]",
  "/base/alchemix/[lineKey]/[tokenId]",
  "/base/alchemix/[lineKey]/[tokenId]/event/[eventId]",
  "/base/alchemix/info",
  "/base/alchemix/transmuter/[lineKey]/[nftId]",
  "/base/alchemix/transmuter/[lineKey]/[nftId]/event/[eventId]",
  "/base/basedollar/[collateralType]/[troveId]",
  "/base/basedollar/[collateralType]/[troveId]/event/[eventId]",
  "/base/basedollar/branches",
  "/base/basedollar/info",
  "/base/basedollar/stability-pool/[collateralType]/[wallet]",
  "/base/basedollar/stability-pool/[collateralType]/[wallet]/event/[eventId]",
  "/base/compound-v3/[market]",
  "/base/compound-v3/[market]/[wallet]",
  "/base/compound-v3/[market]/[wallet]/event/[eventId]",
  "/base/compound-v3/[market]/event/[eventId]",
  "/base/compound-v3/info",
  "/base/compound-v3/markets",
  "/base/compound-v3/markets/[comet]",
  "/base/euler-v2/[wallet]",
  "/base/euler-v2/info",
  "/base/euler-v2/position/[account]/[vault]",
  "/base/fluid/info",
  "/base/fluid/position/[id]",
  "/base/moonwell",
  "/base/moonwell/[wallet]",
  "/base/moonwell/[wallet]/event/[eventId]",
  "/base/moonwell/info",
  "/base/moonwell/markets",
  "/base/moonwell/markets/[asset]",
  "/base/morpho/[wallet]",
  "/base/morpho/[wallet]/[market]",
  "/base/morpho/[wallet]/[market]/event/[eventId]",
  "/base/morpho/info",
  "/base/morpho/markets",
  "/base/morpho/markets/[loanToken]",
  "/base/morpho/markets/[loanToken]/[marketId]",
  "/base/morpho/vaults",
  "/base/morpho/vaults/[vault]",
  "/base/morpho/vaults/[vault]/[holder]",
  "/base/morpho/vaults/[vault]/[holder]/event/[eventId]",
  "/base/morpho/vaults/info",
  "/base/pancakeswap-v3/info",
  "/base/pancakeswap-v3/position/[id]",
  "/base/seamless",
  "/base/seamless/[wallet]",
  "/base/seamless/[wallet]/event/[eventId]",
  "/base/seamless/info",
  "/base/seamless/markets",
  "/base/seamless/markets/[asset]",
  "/base/uniswap-v3/info",
  "/base/uniswap-v3/position/[id]",
  "/base/uniswap-v4/info",
  "/base/uniswap-v4/position/[id]",
  "/ethereum/aave-v3",
  "/ethereum/aave-v3/[wallet]",
  "/ethereum/aave-v3/[wallet]/event/[eventId]",
  "/ethereum/aave-v3/info",
  "/ethereum/aave-v3/markets",
  "/ethereum/aave-v3/markets/[asset]",
  "/ethereum/aave-v3/vaults",
  "/ethereum/aave-v3/vaults/[vault]",
  "/ethereum/aave-v3/vaults/[vault]/[holder]",
  "/ethereum/aave-v3/vaults/[vault]/[holder]/event/[eventId]",
  "/ethereum/aave-v4/hubs",
  "/ethereum/aave-v4/info",
  "/ethereum/aave-v4/markets",
  "/ethereum/aave-v4/markets/[spoke]",
  "/ethereum/aave-v4/markets/[spoke]/[asset]",
  "/ethereum/aave-v4/spoke/[spoke]/[wallet]",
  "/ethereum/aave-v4/spoke/[spoke]/[wallet]/event/[eventId]",
  "/ethereum/alchemix/[lineKey]/[tokenId]",
  "/ethereum/alchemix/[lineKey]/[tokenId]/event/[eventId]",
  "/ethereum/alchemix/info",
  "/ethereum/alchemix/transmuter/[lineKey]/[nftId]",
  "/ethereum/alchemix/transmuter/[lineKey]/[nftId]/event/[eventId]",
  "/ethereum/alchemix/v2/[lineKey]/[account]",
  "/ethereum/alchemix/v2/[lineKey]/[account]/event/[eventId]",
  "/ethereum/asymmetry/[collateralType]/[troveId]",
  "/ethereum/asymmetry/[collateralType]/[troveId]/event/[eventId]",
  "/ethereum/asymmetry/branches",
  "/ethereum/asymmetry/info",
  "/ethereum/asymmetry/stability-pool/[collateralType]/[wallet]",
  "/ethereum/asymmetry/stability-pool/[collateralType]/[wallet]/event/[eventId]",
  "/ethereum/balancer-v3",
  "/ethereum/balancer-v3/[wallet]",
  "/ethereum/balancer-v3/info",
  "/ethereum/balancer-v3/position/[pool]/[wallet]",
  "/ethereum/compound-v2/[wallet]",
  "/ethereum/compound-v2/[wallet]/event/[eventId]",
  "/ethereum/compound-v2/info",
  "/ethereum/compound-v2/markets",
  "/ethereum/compound-v2/markets/[asset]",
  "/ethereum/compound-v3/[market]/[wallet]",
  "/ethereum/compound-v3/[market]/[wallet]/event/[eventId]",
  "/ethereum/compound-v3/info",
  "/ethereum/compound-v3/markets",
  "/ethereum/compound-v3/markets/[comet]",
  "/ethereum/cow",
  "/ethereum/cow/[wallet]",
  "/ethereum/cow/info",
  "/ethereum/dolomite/[owner]/[accountNumber]",
  "/ethereum/dolomite/[owner]/[accountNumber]/event/[eventId]",
  "/ethereum/dolomite/info",
  "/ethereum/dolomite/markets",
  "/ethereum/ebisu/[collateralType]/[troveId]",
  "/ethereum/ebisu/[collateralType]/[troveId]/event/[eventId]",
  "/ethereum/ebisu/branches",
  "/ethereum/ebisu/info",
  "/ethereum/ebisu/stability-pool/[collateralType]/[wallet]",
  "/ethereum/ebisu/stability-pool/[collateralType]/[wallet]/event/[eventId]",
  "/ethereum/fluid/[nft]",
  "/ethereum/fluid/[nft]/event/[eventId]",
  "/ethereum/fluid/info",
  "/ethereum/fluid/vaults",
  "/ethereum/fluid/vaults/[vault]",
  "/ethereum/frankencoin",
  "/ethereum/frankencoin/[position]",
  "/ethereum/frankencoin/[position]/event/[eventId]",
  "/ethereum/frankencoin/info",
  "/ethereum/frankencoin/system",
  "/ethereum/fx/[position]",
  "/ethereum/fx/[position]/event/[eventId]",
  "/ethereum/fx/info",
  "/ethereum/fx/pools",
  "/ethereum/fx/pools/[pool]",
  "/ethereum/lido",
  "/ethereum/lido/[wallet]",
  "/ethereum/lido/info",
  "/ethereum/lido-lend/[positionId]",
  "/ethereum/lido-lend/[positionId]/event/[eventId]",
  "/ethereum/lido-lend/map/[address]",
  "/ethereum/lido-lend/markets/[marketId]",
  "/ethereum/liquity-v1",
  "/ethereum/liquity-v1/[wallet]",
  "/ethereum/liquity-v1/[wallet]/event/[eventId]",
  "/ethereum/liquity-v1/info",
  "/ethereum/liquity-v1/system",
  "/ethereum/liquity-v2/branches",
  "/ethereum/liquity-v2/info",
  "/ethereum/liquity-v2/stability-pool",
  "/ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]",
  "/ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]/event/[eventId]",
  "/ethereum/liquity-v2/trove/[collateralType]/[troveId]",
  "/ethereum/liquity-v2/trove/[collateralType]/[troveId]/event/[eventId]",
  "/ethereum/llamalend/[controller]/[user]",
  "/ethereum/llamalend/[controller]/[user]/event/[eventId]",
  "/ethereum/llamalend/info",
  "/ethereum/llamalend/markets",
  "/ethereum/llamalend/markets/[controller]",
  "/ethereum/makerdao/[vault]",
  "/ethereum/makerdao/[vault]/event/[eventId]",
  "/ethereum/makerdao/ilks/[ilk]",
  "/ethereum/makerdao/info",
  "/ethereum/makerdao/system",
  "/ethereum/maple",
  "/ethereum/maple/[wallet]",
  "/ethereum/maple/[wallet]/event/[eventId]",
  "/ethereum/maple/info",
  "/ethereum/maple/pools",
  "/ethereum/maple/pools/[pool]",
  "/ethereum/moonwell",
  "/ethereum/moonwell/[wallet]",
  "/ethereum/moonwell/[wallet]/event/[eventId]",
  "/ethereum/moonwell/info",
  "/ethereum/moonwell/markets",
  "/ethereum/moonwell/markets/[asset]",
  "/ethereum/morpho/[positionId]",
  "/ethereum/morpho/[positionId]/event/[eventId]",
  "/ethereum/morpho/info",
  "/ethereum/morpho/markets",
  "/ethereum/morpho/markets/[loanToken]",
  "/ethereum/morpho/markets/[loanToken]/[marketId]",
  "/ethereum/morpho/vaults",
  "/ethereum/morpho/vaults/[vault]",
  "/ethereum/morpho/vaults/[vault]/[holder]",
  "/ethereum/morpho/vaults/[vault]/[holder]/event/[eventId]",
  "/ethereum/morpho/vaults/info",
  "/ethereum/pendle/[wallet]",
  "/ethereum/pendle/[wallet]/[market]",
  "/ethereum/pendle/info",
  "/ethereum/pendle/markets",
  "/ethereum/pendle/markets/[market]",
  "/ethereum/pwn/[wallet]",
  "/ethereum/pwn/[wallet]/event/[eventId]",
  "/ethereum/pwn/book",
  "/ethereum/pwn/info",
  "/ethereum/sky-savings/[holder]",
  "/ethereum/sky-savings/[holder]/event/[eventId]",
  "/ethereum/sky-savings/info",
  "/ethereum/sky-savings/rates",
  "/ethereum/spark",
  "/ethereum/spark/[wallet]",
  "/ethereum/spark/[wallet]/event/[eventId]",
  "/ethereum/spark/info",
  "/ethereum/spark/markets",
  "/ethereum/spark/markets/[asset]",
  "/ethereum/uniswap-v3/info",
  "/ethereum/uniswap-v3/position/[id]",
  "/ethereum/uniswap-v4/info",
  "/ethereum/uniswap-v4/position/[id]",
  "/ethereum/yearn",
  "/ethereum/yearn/vaults",
  "/ethereum/yearn/vaults/[vault]",
  "/ethereum/yearn/vaults/[vault]/[holder]",
  "/ethereum/yearn/vaults/[vault]/[holder]/event/[eventId]",
  "/sepolia/polaris/[market]/[id]",
  "/sepolia/polaris/[market]/[id]/event/[eventId]",
  "/sepolia/polaris/info",
  "/sepolia/polaris/markets",
  "/sepolia/polaris/reserve-loans/[id]",
  "/sepolia/polaris/reserve-loans/[id]/event/[eventId]",
  "/sepolia/polaris/stability-pool/[market]/[id]",
  "/sepolia/polaris/stability-pool/[market]/[id]/event/[eventId]",
  "/vaults/products",
  "/wallet/[address]",
];

type Params = Record<string, string | string[] | undefined> | null | undefined;

const segments = (p: string) => p.split("/").filter(Boolean);

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const same = (seg: string, value: string) => seg === value || decode(seg) === decode(value);

/** Whether `template` is the route that served `pathname`, given the params
 *  it served (`useParams()`). */
export function routeMatches(template: string, pathname: string, params: Params): boolean {
  const t = segments(template);
  const p = segments(pathname);
  for (let i = 0; i < t.length; i++) {
    const seg = t[i];
    const catchAll = /^\[\[?\.\.\.(.+?)\]\]?$/.exec(seg);
    if (catchAll) {
      const v = params?.[catchAll[1]];
      const rest = p.slice(i);
      const vs = v == null ? [] : Array.isArray(v) ? v : [v];
      if (rest.length === 0) return seg.startsWith("[[") && vs.length === 0;
      return vs.length === rest.length && rest.every((s, j) => same(s, vs[j]));
    }
    if (i >= p.length) return false;
    const dyn = /^\[(.+)\]$/.exec(seg);
    if (dyn) {
      const v = params?.[dyn[1]];
      if (typeof v !== "string" || !same(p[i], v)) return false;
    } else if (p[i] !== seg) return false;
  }
  return t.length === p.length;
}

/** Whether the standing preference arms the route that served `pathname`. */
export function provPreferenceAllows(pathname: string | null, params: Params): boolean {
  if (pathname == null) return false;
  return PROV_PREFERENCE_ROUTES.some((t) => routeMatches(t, pathname, params));
}
