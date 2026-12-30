// The browser entry learn-more-reach.test.mjs bundles: "Learn more" on a line
// between two figures with receipts, at three line heights.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LearnMoreWords } from "@/components/shared/learn-more-modal";
import { Prov, ProvReceiptsScope, ReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";

const noop = () => {};
const router = { push: noop, replace: noop, refresh: noop, prefetch: noop, back: noop, forward: noop };
const registry = new ReceiptRegistry();
const line = (where: string): Provenance => ({
  kind: "chain",
  summary: `The liquidation threshold, ${where}.`,
  contract: { name: "FluidVaultT1" },
});
const content = { title: "Past the liquidation line", intro: "Anyone can liquidate the position." };

const Figure = ({ at, value }: { at: string; value: string }) => (
  <span data-at={at}>
    <Prov info={line(at)} value={value}>
      {value}%
    </Prov>
  </span>
);

flushSync(() =>
  createRoot(document.getElementById("root")!).render(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/">
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>
          <PathParamsContext.Provider value={{}}>
            <ProvReceiptsScope registry={registry} bounds={false}>
              <div style={{ padding: "300px 16px 600px" }}>
                {[18, 20, 26].map((height) => (
                  <p key={height} data-lines={height} className="text-sm" style={{ lineHeight: `${height}px` }}>
                    <Figure at={`above ${height}`} value="92" />
                    <br />
                    <LearnMoreWords content={content} />
                    <br />
                    <Figure at={`below ${height}`} value="87" />
                  </p>
                ))}
              </div>
              <ProvInspectorLayer />
            </ProvReceiptsScope>
          </PathParamsContext.Provider>
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  ),
);
