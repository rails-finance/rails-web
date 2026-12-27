// An event page's rail map (ui-jobs 947) from a saved answer, built as the
// event pages build it: Liquity V2 from the rail answer through
// `liquityRailContext`, Polaris from the account answer through
// `pethEventMapState` (the page's), each with `?tx=` the event's transaction. Rendered on
// the server by rail-event-map.render.mjs. A .tsx file, so the section reads
// the module instances the pages do.
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LiquityEventMap } from "@/components/protocol/liquity/liquity-event-map";
import { PolarisEventMap } from "@/components/protocol/polaris/polaris-event-map";
import { buildLiquityRailModel, type LiquityRailAnswer } from "@/lib/liquity-v2/rail-map";
import { liquityRailContext } from "@/lib/liquity-v2/rail-map-page";
import { pethEventMapState } from "@/lib/polaris/rail-map-page";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

function Shell({ path, children }: { path: string; children: React.ReactNode }) {
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={path}>
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

export function LiquityEventMapTree({
  address,
  answer,
  tx,
  branch,
}: {
  address: string;
  /** Null: the read failed. */
  answer: LiquityRailAnswer | null;
  tx: string;
  branch: string | null;
}) {
  const state = answer
    ? ({ kind: "ok", model: buildLiquityRailModel(answer, liquityRailContext(address), { tx }) } as const)
    : ({ kind: "unread" } as const);
  return (
    <Shell path={`/ethereum/liquity-v2/stability-pool/${branch ?? "WETH"}/${address}/event/x`}>
      <LiquityEventMap state={state} tx={tx} address={address} branch={branch} />
    </Shell>
  );
}

export function PolarisEventMapTree({
  address,
  answer,
  tx,
}: {
  address: string;
  answer: PolarisPethResponse | null;
  tx: string;
}) {
  const state = pethEventMapState(POLARIS_2026_08, address, answer, tx);
  return (
    <Shell path={`/sepolia/polaris/peth/${address}/event/${tx}`}>
      <PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>
        <PolarisEventMap state={state} tx={tx} address={address} />
      </PolarisDeploymentProvider>
    </Shell>
  );
}
