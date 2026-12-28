// Liquity V2 protocol view (/liquity-v2/branches) — the three collateral
// branches (WETH / wstETH / rETH) side by side, read live from the branches'
// own contracts at one head block. This is the reference deployment's branch
// page, the sibling of /ebisu/branches and /asymmetry/branches: V2 is the
// architecture those forks copy, so it renders through the SAME shared
// LiquityForkBranchesView, parameterized for V2's own truth — three branches,
// BOLD as the debt token, and the three listing selections that reproduce a
// branch's redemption queue (collateralTypes / active / interestRate), each
// named differently here than on the forks.
//
// Server-rendered: a read-only aggregate with no interactivity to hydrate for,
// so the first paint carries real figures (the fork listings' SSR posture). The
// body is wrapped in <ProvSource> so every receipt cites the one head block it
// was read at.

import { LIQUITY_FAMILY_TERMS } from "@/lib/liquity/ltv";
import {
  LiquityForkBranchesView,
  LiquityForkBranchesNote,
} from "@/components/protocol/liquity-fork/liquity-fork-branches-view";
import { ProvSource } from "@/components/shared/provenance";
import { SpDepthStrip } from "@/components/protocol/liquity/sp-depth-strip";
import { loadLiquityV2SpDepth } from "@/lib/sources/chain/liquity-v2-sp-depth";
import { SubPageHeader } from "@/components/shared/sub-page-header";
import { loadLiquityForkBranchesFromChain } from "@/lib/sources/chain/liquity-fork-branches";
import { branchesPageTitle } from "@/lib/liquity-fork/shutdown";
import type { LiquityForkConfig, LiquityForkBranchConfig } from "@/lib/sources/chain/liquity-fork-position";
import { LIQUITY_V2_BRANCHES, DEBT_SYMBOL } from "@/lib/liquity/asset-catalog";
import { branchScopeKeys } from "@/lib/shared/asset-family";
import { TOKEN_ADDRESSES } from "@/lib/shared/token-addresses";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { protocolForHref } from "@/lib/shared/protocols";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { liquityV2CcrDevPin, loadLiquityV2BranchCcr } from "@/lib/sources/chain/liquity-v2-branch-ccr";
import { settleAllBranchCcr } from "@/lib/liquity-v2/branch-ccr";

export const dynamic = "force-dynamic";

export const metadata = listingMetadata({
  title: "Liquity V2 branches",
  canonicalPath: "/ethereum/liquity-v2/branches",
  description:
    "Liquity V2's three collateral branches and the order redemption reaches them, each branch with its own oracle, Max LTV and terms.",
});

const CFG: LiquityForkConfig = {
  protocol: "liquity-v2",
  debtSymbol: DEBT_SYMBOL,
  branches: LIQUITY_V2_BRANCHES as Record<string, LiquityForkBranchConfig>,
};

const PROTOCOL = protocolForHref("/ethereum/liquity-v2")!;

export default async function LiquityV2BranchesPage() {
  // Read straight from the loader rather than through this deployment's own
  // /api/chain/liquity-v2/branches route — same code, one less hop on the server.
  // A development server pinned by LIQUITY_V2_CCR_AT_BLOCK reads the roster at that block too.
  const data = await loadLiquityForkBranchesFromChain(CFG, liquityV2CcrDevPin() ?? undefined);
  // At the roster's block, so the page states one block's figures: the
  // branches against their CCR (ui-jobs 747) and the Stability Pools' depth
  // (ui-jobs 748).
  const at = data.blockNumber > 0 ? data.blockNumber : undefined;
  const [ccrRead, depth] = await Promise.all([
    at != null ? loadLiquityV2BranchCcr(at) : undefined,
    loadLiquityV2SpDepth(at),
  ]);
  const ccr = ccrRead !== undefined ? settleAllBranchCcr(ccrRead) : undefined;

  return (
    <div className="min-h-screen">
      <div className="py-8">
        <SubPageHeader
          protocol={PROTOCOL}
          title={branchesPageTitle(data.branches)}
          block={data.chainStale ? null : data.blockNumber}
          note={<LiquityForkBranchesNote data={data} />}
        />

        {/* Every value inside registers its receipt against this one head block —
            the same block the stamp above names. The depth strip may stand at a
            later block, which it states: where its node had not reached the
            roster's block, it reads once more at head. */}
        <div data-skel-section="page-table">
          <ProvSource source={{ block: data.blockNumber }}>
            <LiquityForkBranchesView
              afterBranches={<SpDepthStrip depth={depth} />}
              scopeKeys={branchScopeKeys(1, LIQUITY_V2_BRANCHES, TOKEN_ADDRESSES.BOLD)}
              ccr={ccr}
              data={data}
              protocolName="Liquity V2"
              basePath="/ethereum/liquity-v2"
              urls={{ filterParam: "collateralTypes", openStatus: "active", rateSort: "interestRate" }}
              learnMore={{
                protocolName: "Liquity V2",
                stablecoin: DEBT_SYMBOL,
                docsLink: { label: "Liquity docs", url: "https://docs.liquity.org" },
                terms: LIQUITY_FAMILY_TERMS["liquity-v2"],
              }}
            />
          </ProvSource>
        </div>
        <ProvInspectorLayer />
      </div>
    </div>
  );
}
