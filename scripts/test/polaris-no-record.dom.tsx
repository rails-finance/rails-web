// The browser entry polaris-no-record, polaris-links-switch and polaris-holder-name .test.mjs
// bundle: a CDP page the server could not seed, or one seeded with a saved
// CDP's rows, its index and live reads answered from `answers`.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { PolarisPositionPage } from "@/components/protocol/polaris/position-page";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { HolderFactsProvider } from "@/components/shared/holder-facts";
import { polarisSummaryFromEvents } from "@/lib/polaris/summary-from-events";
import type { PolarisMarket } from "@/lib/polaris/asset-catalog";
import { buildPolarisTimeline } from "@/lib/sources/api/polaris-timeline";

type Answer = [status: number, body: unknown];
type Answers = { timeline: Answer; positions: Answer; chain: Answer };
const w = window as unknown as { t: unknown };
let answers: Answers;
const reads: string[] = [];
/** Every address the page asked for. */
const asked: string[] = [];
window.fetch = async (input) => {
  const url = String(input);
  asked.push(url);
  const leg = url.includes("/api/chain/polaris/position")
    ? "chain"
    : url.includes("/timeline")
      ? "timeline"
      : url.includes("/api/polaris/positions")
        ? "positions"
        : null;
  if (!leg) return new Response("{}", { status: 404 });
  reads.push(leg);
  const [status, body] = answers[leg];
  return new Response(JSON.stringify(body), { status });
};
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

w.t = {
  /** `holder`: the row's owner. `came`: what the page came with about it. */
  mount(
    a: Answers,
    saved?: { market: PolarisMarket; id: string; rows: Parameters<typeof buildPolarisTimeline>[1] },
    holder?: string,
    came?: { name: string | null | undefined },
  ) {
    answers = a;
    const { market, id } = saved ?? { market: "usdp" as const, id: "999999" };
    const events = saved
      ? buildPolarisTimeline(POLARIS_2026_08, saved.rows, market, id, saved.rows.length).events
      : null;
    const row = holder && events ? polarisSummaryFromEvents(market, id, events) : null;
    const facts = holder && came ? { address: holder, chainId: 11155111, kind: undefined, ipor: null, ...came } : null;
    const path = `/sepolia/polaris/${market}/${id}`;
    history.replaceState(null, "", path);
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        <AppRouterContext.Provider value={router as never}>
          <PathnameContext.Provider value={path}>
            <SearchParamsContext.Provider value={new URLSearchParams() as never}>
              <PathParamsContext.Provider value={{ market, id }}>
                <PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>
                  <HolderFactsProvider value={facts}>
                    <PolarisPositionPage
                      market={market}
                      cdpId={id}
                      initialSummary={row && { ...row, owner: holder! }}
                      initialEvents={events}
                    />
                  </HolderFactsProvider>
                </PolarisDeploymentProvider>
              </PathParamsContext.Provider>
            </SearchParamsContext.Provider>
          </PathnameContext.Provider>
        </AppRouterContext.Provider>,
      ),
    );
  },
  answer: (a: Answers) => void (answers = a),
  reads: () => reads.splice(0).sort(),
  asked: () => asked,
};
