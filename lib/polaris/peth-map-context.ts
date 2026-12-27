// The Polaris rail map's context (ui-jobs 938): the deployment's names from
// the asset catalog, and the links its pop-ups make.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { POLARIS_MARKETS, POLARIS_VENUES, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { polarisStable, polarisTokens } from "@/lib/polaris/contracts";
import { polarisPethAccountHref, polarisPethEventHref } from "@/lib/polaris/routes";
import { BOX_PARAM } from "@/lib/polaris/peth-hub";
import type { RailContext } from "@/lib/polaris/rail-map";
import { pethPlaceHref } from "@/lib/polaris/peth-place-links";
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
export function pethRailContext(d: PolarisDeployment, address: string): RailContext {
  const base = polarisPethAccountHref(d, address);
  const by = <T>(f: (m: PolarisMarket) => T) => Object.fromEntries(POLARIS_MARKETS.map((m) => [m, f(m)]));
  return {
    tokens: {
      ...polarisTokens(d.contracts),
      stables: by((m) => polarisStable(d.contracts, m)),
    },
    contracts: {
      bootstrap: d.contracts.core.bondingCurveBootstrap,
      curve: d.contracts.core.bondingCurve,
      feeRouter: d.contracts.core.feeRouter,
      zap: d.contracts.swapRouter,
      svpeth: d.contracts.tokens.svpeth,
      polar: d.contracts.tokens.polar,
      psm: by((m) => d.contracts.markets[m].psm),
      vault: by((m) => d.contracts.markets[m].vault),
      stabilityPool: by((m) => d.contracts.markets[m].stabilityPool),
      cdpManager: by((m) => d.contracts.markets[m].cdpManager),
      venues: Object.values(POLARIS_VENUES).map((v) => ({
        key: v.key,
        label: v.label,
        address: d.contracts.venues[v.key],
      })),
    },
    timelineHref: (box) => `${base}?${BOX_PARAM}=${encodeURIComponent(box)}#peth-timeline`,
    eventHref: (tx) => polarisPethEventHref(d, address, tx),
    placeHref: (p) => pethPlaceHref(d, p),
    receipts: {
      held: (token, block) => pethHeadProv(d, HELD[token], block),
      token: (symbol, address, block) => pethTokenHeldProv(symbol, address, block),
      spot: (block) => pethHeadProv(d, "spot", block),
      floor: (block) => pethHeadProv(d, "floor", block),
    },
  };
}
