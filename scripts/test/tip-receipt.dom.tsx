// The browser entry tip-receipt.test.mjs bundles: a first view's tip that
// names a figure with its receipt (`Tipped` with figures), a plain tip beside
// it, a token's popover, the page's receipt inspector, and room to scroll.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { AssetPopover } from "@/components/shared/asset-popover";
import { Tipped } from "@/components/shared/first-view/first-view";
import {
  Prov,
  ProvReceiptsScope,
  ReceiptRegistry,
  provInspector,
  type Provenance,
} from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";

const limit: Provenance = {
  kind: "chain",
  summary: "The withdrawal limit the pool's configuration sets, read at the head block.",
  contract: { name: "PoolConfiguration" },
};

const noop = () => {};
const router = { push: noop, replace: noop, refresh: noop, prefetch: noop, back: noop, forward: noop };
const registry = new ReceiptRegistry();

flushSync(() =>
  createRoot(document.getElementById("root")!).render(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/test">
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>
          <PathParamsContext.Provider value={{}}>
            <ProvReceiptsScope registry={registry} bounds={false}>
              <div style={{ padding: "200px 16px 1600px" }}>
                <p data-row="figured">
                  <Tipped
                    tip="Above this LTV the position can no longer withdraw."
                    figures={[{ label: "Withdrawal limit", value: "85.5%", info: limit }]}
                    label="At a glance"
                  >
                    At a glance
                  </Tipped>
                </p>
                <p data-row="plain">
                  <Tipped tip="The block this page is read at." label="Block">
                    Block
                  </Tipped>
                </p>
                <p data-row="token">
                  <AssetPopover symbol="USDC" figure={<Prov info={limit}>85.5</Prov>}>
                    USDC
                  </AssetPopover>
                </p>
                <p data-row="elsewhere">Somewhere else on the page</p>
              </div>
              <ProvInspectorLayer />
            </ProvReceiptsScope>
          </PathParamsContext.Provider>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  ),
);

(window as unknown as { probe: unknown }).probe = {
  arm() {
    provInspector.setArmed(true);
  },
  armed() {
    return provInspector.getArmed();
  },
  pinned() {
    return provInspector.getPin() != null;
  },
};
