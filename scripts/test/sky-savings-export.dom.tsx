// The browser entry sky-savings-export.test.mjs bundles: a Sky Savings
// position's page over a fixture, and what its copy puts on the clipboard.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import SkySavingsPositionView from "@/app/(app)/ethereum/sky-savings/[holder]/position-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";
import type { readSkyFixture } from "@/lib/sky-savings/position-page-fixture";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const asked: string[] = [];
const copied: string[] = [];
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void copied.push(t) } });
window.fetch = async (input) => {
  asked.push(String(input));
  return new Response("", { status: 404 });
};

(window as unknown as { probe: unknown }).probe = {
  asked,
  copied,
  mount(data: NonNullable<Awaited<ReturnType<typeof readSkyFixture>>>) {
    const holder = data.position.data.holder;
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: `/ethereum/sky-savings/${holder}` },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(
                PathParamsContext.Provider,
                { value: { holder } },
                h(
                  PageFixtureProvider,
                  { value: { name: "sample" } } as never,
                  h(
                    PositionCardStripProvider,
                    null,
                    h(SkySavingsPositionView, {
                      position: data.position.data,
                      asOf: data.asOf,
                      gate: data.position.gate!,
                      events: data.timeline.events,
                      totalEvents: data.timeline.total,
                      rateNotes: data.timeline.marketNotes,
                      days: data.days,
                      rates: data.rates,
                      todayDay: Math.floor(Number(data.asOf.timestamp) / 86_400),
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
