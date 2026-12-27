// The browser entry polaris-no-record.test.mjs bundles: a CDP page the server
// could not seed, its index and live reads answered from `answers`.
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

type Answer = [status: number, body: unknown];
type Answers = { timeline: Answer; positions: Answer; chain: Answer };
const w = window as unknown as { t: unknown };
let answers: Answers;
const reads: string[] = [];
window.fetch = async (input) => {
  const url = String(input);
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
  mount(a: Answers) {
    answers = a;
    const path = "/sepolia/polaris/usdp/999999";
    history.replaceState(null, "", path);
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        <AppRouterContext.Provider value={router as never}>
          <PathnameContext.Provider value={path}>
            <SearchParamsContext.Provider value={new URLSearchParams() as never}>
              <PathParamsContext.Provider value={{ market: "usdp", id: "999999" }}>
                <PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>
                  <PolarisPositionPage market="usdp" cdpId="999999" initialSummary={null} initialEvents={null} />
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
};
