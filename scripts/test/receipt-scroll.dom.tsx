// The browser entry receipt-scroll.test.mjs bundles: the pane's two cards side
// by side (swipe-cards.tsx) before a list, as a position page has them, with one
// figure on the hidden Figures card and again in the list. `mount` takes where
// each stands, in px from the page's top, and whether the list has it.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { SwipeCards } from "@/components/shared/swipe-cards";
import {
  Prov,
  ProvReceiptsScope,
  ReceiptRegistry,
  provInspector,
  type Provenance,
} from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";

const noop = () => {};
const router = { push: noop, replace: noop, refresh: noop, prefetch: noop, back: noop, forward: noop };
const debt: Provenance = { kind: "chain", summary: "The debt the position owes.", contract: { name: "Pool" } };

const Figure = ({ on, top, left }: { on: string; top: number; left: number }) => (
  <span data-on={on} style={{ position: "absolute", top, left }}>
    <Prov info={debt} value="31400">
      31.4K
    </Prov>
  </span>
);

function Page({ hidden, listed }: { hidden: number; listed: number | null }) {
  const [at, setAt] = useState("chart");
  return (
    <div style={{ position: "relative", height: 3000 }}>
      <div data-tab={at} style={{ position: "absolute", left: 600, width: 500, height: 2400, display: "flex" }}>
        <SwipeCards
          cards={[
            { key: "chart", node: "A chart" },
            {
              key: "figures",
              node: (
                <div style={{ position: "relative" }}>
                  {/* Past the card's middle: a scroll to one short of it snaps back to Chart. */}
                  <Figure on="card" top={hidden} left={380} />
                </div>
              ),
            },
          ]}
          at={at}
          onAt={setAt}
          onSeen={noop}
          idBase="event-pane"
          top=""
        />
      </div>
      {listed != null && <Figure on="list" top={listed} left={40} />}
    </div>
  );
}

(window as unknown as { t: unknown }).t = {
  mount(hidden: number, listed: number | null) {
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        <AppRouterContext.Provider value={router as never}>
          <PathnameContext.Provider value="/test">
            <SearchParamsContext.Provider value={new URLSearchParams() as never}>
              <ProvReceiptsScope registry={new ReceiptRegistry()} bounds={false}>
                <Page hidden={hidden} listed={listed} />
                <ProvInspectorLayer />
              </ProvReceiptsScope>
            </SearchParamsContext.Provider>
          </PathnameContext.Provider>
        </AppRouterContext.Provider>,
      ),
    );
    provInspector.setArmed(true);
  },
};
