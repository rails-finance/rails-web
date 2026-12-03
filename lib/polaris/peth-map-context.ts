// The Polaris rail map's context (ui-jobs 938): the deployment's names from
// the asset catalog, and the links its pop-ups make.

import {
  FPETH,
  PETH,
  POLAR,
  POLARIS_CORE,
  POLARIS_MARKET_CONFIG,
  POLARIS_MARKETS,
  POLARIS_VENUES,
  POLARIS_WETH,
  POLARIS_SWAP_ROUTER,
  type PolarisMarket,
  SVPETH,
  VPETH,
} from "@/lib/polaris/asset-catalog";
import { polarisPethAccountHref, polarisPethEventHref } from "@/lib/polaris/routes";
import { BOX_PARAM } from "@/lib/polaris/peth-hub";
import type { RailContext } from "@/lib/polaris/rail-map";
import { pethPlaceHref } from "@/lib/polaris/peth-place-links";
import { explorerUrl, SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";
import { pethHeadProv, pethTokenHeldProv } from "@/lib/polaris/peth-provenance";

/** The head read behind each balance the address's box states. */
const HELD = {
  peth: "pethHeld",
  fpeth: "fpethHeld",
  vpeth: "vpethHeld",
  svpeth: "svpethHeld",
} as const;

/** The rail map page's context (ui-jobs 938): the deployment's tokens and
 *  contracts, the account timeline filtered to a route (`?box=`), one
 *  transaction's event page, and each place's page. The account page reads the same context to resolve a
 *  route's `?box=` key (`pethBoxTxs`). */
export function pethRailContext(address: string): RailContext {
  const base = polarisPethAccountHref(address);
  const by = <T>(f: (m: PolarisMarket) => T) => Object.fromEntries(POLARIS_MARKETS.map((m) => [m, f(m)]));
  return {
    tokens: {
      peth: PETH,
      fpeth: FPETH,
      vpeth: VPETH,
      svpeth: SVPETH,
      weth: POLARIS_WETH,
      polar: POLAR,
      stables: by((m) => POLARIS_MARKET_CONFIG[m].stable),
    },
    contracts: {
      bootstrap: POLARIS_CORE.bondingCurveBootstrap,
      curve: POLARIS_CORE.bondingCurve,
      feeRouter: POLARIS_CORE.feeRouter,
      zap: POLARIS_SWAP_ROUTER,
      svpeth: SVPETH.address,
      polar: POLAR.address,
      psm: by((m) => POLARIS_MARKET_CONFIG[m].psm),
      vault: by((m) => POLARIS_MARKET_CONFIG[m].vault.address),
      stabilityPool: by((m) => POLARIS_MARKET_CONFIG[m].stabilityPool),
      cdpManager: by((m) => POLARIS_MARKET_CONFIG[m].cdpManager),
      venues: Object.values(POLARIS_VENUES).map((v) => ({
        key: v.key,
        label: v.label,
        address: v.address,
      })),
    },
    timelineHref: (box) => `${base}?${BOX_PARAM}=${encodeURIComponent(box)}#peth-timeline`,
    eventHref: (tx) => polarisPethEventHref(address, tx),
    placeHref: pethPlaceHref,
    explorerHref: (a) => explorerUrl(SEPOLIA_CHAIN_ID, "address", a),
    receipts: {
      held: (token, block) => pethHeadProv(HELD[token], block),
      token: (symbol, address, block) => pethTokenHeldProv(symbol, address, block),
      spot: (block) => pethHeadProv("spot", block),
      floor: (block) => pethHeadProv("floor", block),
    },
  };
}
