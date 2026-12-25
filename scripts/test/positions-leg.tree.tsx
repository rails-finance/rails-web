// Position pages whose server seeded the timeline beside a failed positions
// read (lib/shared/position-tail-page-data.ts, `positionsFailed`), rendered on
// the server by positions-leg.render.mjs. A .tsx file, so the views read the
// module instances the pages do.
import type { ReactNode } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  SearchParamsContext,
  PathParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import AaveV3PositionDetail from "@/app/(app)/ethereum/aave-v3/[wallet]/position-view";
import CompoundPositionView from "@/app/(app)/ethereum/compound-v3/[market]/[wallet]/position-view";
import PwnLoanView from "@/app/(app)/ethereum/pwn/[wallet]/position-view";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { NO_PLACE } from "@/lib/aave-v3/family-place";
import type { AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";

function Contexts({ path, params, children }: { path: string; params: object; children: ReactNode }) {
  const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={path}>
        <PathParamsContext.Provider value={params as never}>
          <SearchParamsContext.Provider value={new URLSearchParams() as never}>{children}</SearchParamsContext.Provider>
        </PathParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

export function AaveV3Tree({
  wallet,
  market,
  events,
}: {
  wallet: string;
  market: AaveV3MarketKey;
  events: BaseActivityEvent[];
}) {
  return (
    <Contexts path={`/ethereum/aave-v3/${wallet}`} params={{ wallet }}>
      <AaveV3PositionDetail
        wallet={wallet}
        market={market}
        initialPosition={null}
        seed={{ ...NO_PLACE, events, cutoffBlock: null, opening: null, grouped: null, positionsFailed: true }}
      />
    </Contexts>
  );
}

export function CompoundV3Tree({
  wallet,
  market,
  events,
  positionsFailed = true,
}: {
  wallet: string;
  market: string;
  events: BaseActivityEvent[];
  /** False: the positions read answered, with no row. */
  positionsFailed?: boolean;
}) {
  return (
    <Contexts path={`/ethereum/compound-v3/${market}/${wallet}`} params={{ market, wallet }}>
      <CompoundPositionView
        wallet={wallet}
        market={market}
        initialPosition={null}
        initialEvents={events}
        initialCutoffBlock={null}
        initialOpening={null}
        initialGrouped={null}
        initialPositionsFailed={positionsFailed}
      />
    </Contexts>
  );
}

/** PWN, its roster answered (`summaries`) or failed (null). */
export function PwnTree({
  wallet,
  loanParam,
  summaries,
  events,
}: {
  wallet: string;
  loanParam: string | null;
  summaries: [] | null;
  events: BaseActivityEvent[];
}) {
  return (
    <Contexts path={`/ethereum/pwn/${wallet}`} params={{ wallet }}>
      <PwnLoanView
        wallet={wallet}
        loanParam={loanParam}
        initialSummaries={summaries}
        initialEvents={events}
        initialCutoffBlock={null}
        initialOpening={null}
        initialPositionsFailed={summaries == null}
      />
    </Contexts>
  );
}

/** The slot once the client's own read of the positions leg failed too. */
export function FailedSlotTree() {
  return (
    <Contexts path="/" params={{}}>
      <PositionsLegSlot status="failed" onRetry={() => {}} />
    </Contexts>
  );
}
