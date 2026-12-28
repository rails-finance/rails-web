// The browser entry aave-v4-export.test.mjs bundles: an Aave V4 position's page
// over a fixture, and what its copy puts on the clipboard.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import AaveV4PositionView from "@/app/(app)/ethereum/aave-v4/spoke/[spoke]/[wallet]/position-view";
import AaveV4BaseSpokeView from "@/components/protocol/aave-v4/aave-v4-base-spoke-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";
import type { readAaveV4PageFixture } from "@/lib/aave-v4/position-page-fixture";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const asked: string[] = [];
const copied: string[] = [];
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void copied.push(t) } });
window.fetch = async (input) => {
  asked.push(String(input));
  return new Response("", { status: 404 });
};

interface Saved {
  wallet: string;
  tail: NonNullable<Awaited<ReturnType<typeof readAaveV4PageFixture>>>;
  base?: boolean;
}

(window as unknown as { probe: unknown }).probe = {
  asked,
  copied,
  mount({ wallet, tail, base }: Saved) {
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: `/ethereum/aave-v4/spoke/main/${wallet}` },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(
                PathParamsContext.Provider,
                { value: { spoke: "main", wallet } },
                h(
                  PageFixtureProvider,
                  { value: { name: "sample" } } as never,
                  h(
                    PositionCardStripProvider,
                    null,
                    h((base ? AaveV4BaseSpokeView : AaveV4PositionView) as typeof AaveV4PositionView, {
                      wallet,
                      spokeName: "Main",
                      spokeSlug: "main",
                      initialChain: tail.chain,
                      initialEvents: tail.events,
                      initialPositionsFailed: false,
                      initialSpokeTotalEvents: tail.spokeTotalEvents,
                      initialLeftOutUnknown: tail.leftOutUnknown,
                      initialServedStatus: tail.servedStatus,
                      fixtureOracle: tail.oracle,
                      fixtureSeries: tail.series,
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  },
};
