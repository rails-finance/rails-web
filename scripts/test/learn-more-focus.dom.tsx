// The browser entry learn-more-focus.test.mjs bundles: a Learn more whose text
// names a figure with its receipt, on the page and inside a phone sheet, the
// page's receipt inspector, and controls before and after.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LearnMoreWords } from "@/components/shared/learn-more-modal";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import {
  Prov,
  ProvReceiptsScope,
  ReceiptRegistry,
  provInspector,
  type Provenance,
} from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";

const penalty: Provenance = {
  kind: "chain",
  summary: "The liquidation penalty the vault sets, read at the head block.",
  contract: { name: "FluidVaultT1" },
};

const noop = () => {};
const router = { push: noop, replace: noop, refresh: noop, prefetch: noop, back: noop, forward: noop };
const registry = new ReceiptRegistry();
const content = {
  title: "Past the liquidation line",
  intro: "Anyone can liquidate the position, at a 3% penalty.",
  links: [{ label: "Fluid's docs", url: "https://docs.fluid.instadapp.io/" }],
};

function Words() {
  return (
    <LearnMoreWords
      content={content}
      intro={
        <>
          Anyone can liquidate the position, at a{" "}
          <Prov info={penalty} value="3">
            3%
          </Prov>{" "}
          penalty.
        </>
      }
    />
  );
}

function Page() {
  const [sheet, setSheet] = useState(false);
  return (
    <div style={{ padding: "80px 16px 1200px" }}>
      <button data-before="">Before</button>
      <p data-row="page">
        <Words />
      </p>
      <button data-open-sheet="" onClick={() => setSheet(true)}>
        Open the sheet
      </button>
      {sheet && (
        <MobileSheet label="A sheet" onClose={() => setSheet(false)}>
          <div data-row="sheet">
            <Words />
          </div>
        </MobileSheet>
      )}
    </div>
  );
}

flushSync(() =>
  createRoot(document.getElementById("root")!).render(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/test">
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>
          <PathParamsContext.Provider value={{}}>
            <ProvReceiptsScope registry={registry} bounds={false}>
              <Page />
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
  pinned() {
    return provInspector.getPin() != null;
  },
};
