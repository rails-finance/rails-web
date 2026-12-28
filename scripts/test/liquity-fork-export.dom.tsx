// The browser entry liquity-fork-export.test.mjs bundles: an Ebisu or Asymmetry
// Trove's page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import AsymmetryTroveDetail from "@/app/(app)/ethereum/asymmetry/[collateralType]/[troveId]/trove-view";
import EbisuTroveDetail from "@/app/(app)/ethereum/ebisu/[collateralType]/[troveId]/trove-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import type { LiquityForkTroveSeed } from "@/hooks/useLiquityForkTrove";
import { probeCopy } from "./export-page-mount";

/** `surplus` answers the collateral-surplus read, which a fixture page does not ask for. */
type Saved = LiquityForkTroveSeed & { fork: "ebisu" | "asymmetry"; surplus?: unknown };

let surplusRead: unknown = null;
probeCopy(({ fork, surplus, ...seed }: Saved) => {
  const detail = h(fork === "ebisu" ? EbisuTroveDetail : AsymmetryTroveDetail, seed);
  surplusRead = surplus ?? null;
  return {
    path: `/ethereum/${fork}/${seed.collateralType}/${seed.troveId}`,
    params: { collateralType: seed.collateralType, troveId: seed.troveId },
    element: surplus ? h(PageFixtureProvider, { value: null, children: detail }) : detail,
  };
});
const unread = window.fetch;
window.fetch = async (input, init) => {
  const answer = await unread(input, init);
  return surplusRead && String(input).includes("/coll-surplus") ? Response.json(surplusRead) : answer;
};
