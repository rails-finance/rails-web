// The browser entry liquity-v2-export.test.mjs bundles: a Liquity V2 Trove's
// page over a fixture, and what its copy puts on the clipboard.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import TroveView from "@/app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/trove-view";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";
import type { TroveTail } from "@/lib/liquity/trove-page-data";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const asked: string[] = [];
const copied: string[] = [];
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => void copied.push(t) } });
let whole: unknown[] | null = null;
window.fetch = async (input) => {
  asked.push(String(input));
  if (whole && String(input).includes("/timeline"))
    return Response.json({ events: whole, totalEvents: whole.length, pagination: { hasMore: false } });
  return new Response("", { status: 404 });
};

interface Saved {
  collateralType: string;
  troveId: string;
  tail: TroveTail;
  /** The timeline's answer, whole; none, and the read fails. */
  history?: unknown[];
}

(window as unknown as { probe: unknown }).probe = {
  asked,
  copied,
  /** The timeline answers from here on. */
  answer: (history: unknown[]) => void (whole = history),
  mount({ collateralType, troveId, tail, history }: Saved) {
    whole = history ?? null;
    const path = `/ethereum/liquity-v2/trove/${collateralType}/${troveId}`;
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: path },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(
                PathParamsContext.Provider,
                { value: { collateralType, troveId } },
                h(
                  PageFixtureProvider,
                  { value: { name: "sample" } } as never,
                  h(
                    PositionCardStripProvider,
                    null,
                    h(TroveView, {
                      collateralType,
                      troveId,
                      initialTrove: tail.trove,
                      initialEvents: tail.events,
                      initialTotalEvents: tail.hasMore ? tail.totalEvents : null,
                      initialPrices: tail.prices,
                      renderedAt: Date.now() / 1000,
                      detail: true,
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
