// The browser entry receipt-notes.test.mjs bundles: a figure with a note, one
// without, Liquity V2's table, and the page's inspector.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { Prov, ProvReceiptsScope, ReceiptRegistry, provInspector } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { PositionsTable } from "@/components/shared/positions-table";
import { LIQUITY_V2_POSITIONS_TABLE } from "@/components/protocol/liquity/positions-table";
import { debtUsdProv } from "@/lib/liquity/trove-card-provenance";
import { drawnFigure } from "@/lib/shared/drawn-figures";
import type { TroveSummary } from "@/types/api/trove";

const noop = () => {};
const router = { push: noop, replace: noop, refresh: noop, prefetch: noop, back: noop, forward: noop };
const registry = new ReceiptRegistry();
const debt = debtUsdProv("BOLD", 1234.56, { kind: "chain", summary: "The debt." });
const plain = { ...debt, words: undefined };

flushSync(() =>
  createRoot(document.getElementById("root")!).render(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/test">
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>
          <PathParamsContext.Provider value={{}}>
            <ProvReceiptsScope registry={registry} bounds={false}>
              <p id="noted">
                <Prov info={debt} value="1234.567890123456789" symbol="BOLD">
                  1.23K
                </Prov>
              </p>
              <p id="plain">
                <Prov info={plain} value="7">
                  7
                </Prov>
              </p>
            </ProvReceiptsScope>
            <PositionsTable<TroveSummary>
              rows={[]}
              parts={LIQUITY_V2_POSITIONS_TABLE}
              hrefFor={() => null}
              keyFor={(t) => t.id}
            />
            <ProvInspectorLayer />
          </PathParamsContext.Provider>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  ),
);

(window as unknown as { probe: unknown }).probe = {
  arm: (on: boolean) => flushSync(() => provInspector.setArmed(on)),
  registered: () => registry.getEntries().length,
  exact: () => drawnFigure(document.querySelector("#noted > span")!),
};
