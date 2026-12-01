// The deployment's names the Polaris map's fill reads (ui-jobs 873), from the
// asset catalog, the link to an address's timeline filtered to one edge, and
// the explanation drawer's links.

import { MAP_EDGE_PARAM } from "@/lib/shared/protocol-map/types";
import {
  FPETH,
  PETH,
  POLAR,
  POLARIS_CORE,
  POLARIS_MARKET_CONFIG,
  POLARIS_MARKETS,
  POLARIS_VENUES,
  POLARIS_WETH,
  POLARIS_ZAP_ROUTER,
  type PolarisMarket,
  SVPETH,
  VPETH,
} from "@/lib/polaris/asset-catalog";
import { polarisPethAccountHref, polarisPethEventHref } from "@/lib/polaris/routes";
import { BOX_PARAM } from "@/lib/polaris/peth-hub";
import type { RailContext } from "@/lib/polaris/rail-map";
import { pethPlaceHref } from "@/lib/polaris/peth-place-links";
import { explorerUrl, SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";
import type { PethMapContext } from "@/lib/polaris/peth-map-fill";
import type { PethMapExplainContext } from "@/lib/polaris/peth-map-explanation";
import {
  pethCdpPlaceProv,
  pethCdpTotalProv,
  pethHeadProv,
  pethTokenHeldProv,
  pethLoanPlaceProv,
  pethLoanTotalProv,
  pethLpProv,
  pethLpTotalProv,
  pethSpPlaceProv,
  pethSpTotalProv,
  pethSvpethRewardsProv,
} from "@/lib/polaris/peth-provenance";
import type { PolarisVenueKey } from "@/lib/polaris/asset-catalog";

/** The head read behind each balance the address's box states. */
const HELD = {
  peth: "pethHeld",
  fpeth: "fpethHeld",
  vpeth: "vpethHeld",
  svpeth: "svpethHeld",
  svpethVpeth: "svpethVpeth",
} as const;

export function pethMapContext(address: string): PethMapContext {
  const stables = POLARIS_MARKETS.map((m) => POLARIS_MARKET_CONFIG[m].stable);
  return {
    chain: "sepolia",
    peth: PETH,
    fpeth: FPETH,
    vpeth: VPETH,
    svpeth: SVPETH,
    weth: POLARIS_WETH,
    others: Object.fromEntries([...stables, POLAR].map((t) => [t.address.toLowerCase(), t])),
    marketSymbol: Object.fromEntries(POLARIS_MARKETS.map((m) => [m, POLARIS_MARKET_CONFIG[m].stable.symbol])),
    // The map's boxes are narrow: each venue by its short name.
    venueLabel: {
      venue_curve_tripool: "Curve pool",
      venue_univ2_polar_peth: "pETH/POLAR pair",
      venue_univ2_peth_weth: "pETH/WETH pair",
    } satisfies Record<keyof typeof POLARIS_VENUES, string>,
    // The places section's receipts (C24·polaris), so a figure both sections
    // show reads the same in each.
    receipts: {
      held: (what, block) =>
        what === "svpethRewards" ? pethSvpethRewardsProv(block) : pethHeadProv(HELD[what], block),
      cdpTotal: pethCdpTotalProv,
      cdp: pethCdpPlaceProv,
      spTotal: pethSpTotalProv,
      sp: pethSpPlaceProv,
      loanTotal: pethLoanTotalProv,
      loan: pethLoanPlaceProv,
      lpTotal: pethLpTotalProv,
      lp: (venue, block) => pethLpProv(venue as PolarisVenueKey, block),
    },
    timelineHref: (edgeId) =>
      `${polarisPethAccountHref(address)}?${MAP_EDGE_PARAM}=${encodeURIComponent(edgeId)}#peth-timeline`,
  };
}

/** The explanation drawer's links: an event on the timeline (its `?at=`
 *  landing), or on its event page where its row was read after the first
 *  read, and the timeline filtered to several edges. */
export function pethMapExplainContext(address: string): PethMapExplainContext {
  const base = polarisPethAccountHref(address);
  return {
    eventHref: (eventId, later) =>
      later ? polarisPethEventHref(address, eventId) : `${base}?at=${encodeURIComponent(eventId)}`,
    edgesHref: (edgeIds) => `${base}?${MAP_EDGE_PARAM}=${edgeIds.map(encodeURIComponent).join(",")}#peth-timeline`,
    marketOrder: POLARIS_MARKETS.map((m) => POLARIS_MARKET_CONFIG[m].stable.symbol),
  };
}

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
      zap: POLARIS_ZAP_ROUTER,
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
