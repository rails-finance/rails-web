// The browser entry receipt-in-layers.test.mjs bundles: a figure with its
// receipt in the phone's event view, in a phone sheet with a handle, modal and live, in the
// side panel filling the window, and in a modal nothing here knows of.
import { useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { EventPaneRoot, useEventPane } from "@/components/shared/event-pane";
import { EventView } from "@/components/shared/event-view";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { usePaneFull } from "@/components/shared/pane-full";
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
const registry = new ReceiptRegistry();
const debt: Provenance = {
  kind: "chain",
  summary: "The debt the position owes. ".repeat(60),
  contract: { name: "Pool" },
};
const Figure = () => (
  <p data-figure="">
    Owes{" "}
    <Prov info={debt} value="31400">
      31.4K
    </Prov>
  </p>
);
const tall = { height: 1600 };

function View() {
  const [open, setOpen] = useState(false);
  const [event, setEvent] = useState(1);
  const [tab, setTab] = useState("overview");
  return (
    <>
      <button data-open="" onClick={() => setOpen(true)}>
        View event
      </button>
      <EventView
        open={open}
        onOpen={() => setOpen(true)}
        onClose={() => setOpen(false)}
        onStep={(d) => setEvent((e) => e + d)}
        can={{ back: true, on: true }}
        event={String(event)}
        label="Event"
        title={`Event ${event}`}
        steps={<button>Next</button>}
        data={{ "data-event-pane": "figures" }}
      >
        {{
          fixed: (
            <button data-tab={tab} onClick={() => setTab("debt")}>
              Debt
            </button>
          ),
          figures: (
            <div key={event} style={tall}>
              <div style={{ height: 120 }} />
              <Figure />
            </div>
          ),
        }}
      </EventView>
    </>
  );
}

function Sheet({ live = false }: { live?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-open="" onClick={() => setOpen(true)}>
        Open the sheet
      </button>
      {open && (
        <MobileSheet label="A sheet" mode={live ? "live" : "modal"} dismiss backCloses onClose={() => setOpen(false)}>
          <Figure />
          <div style={{ height: 300 }} />
        </MobileSheet>
      )}
    </>
  );
}

function Full() {
  const pane = useEventPane();
  const split = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const full = usePaneFull(pane, column, split, true);
  return (
    <div ref={split}>
      <a href="#list">The list</a>
      <div ref={column} {...full} data-column="">
        <button data-open="" data-pane-full-button="" onClick={() => pane!.set({ full: !pane!.get().full })}>
          Full screen
        </button>
        <Figure />
      </div>
    </div>
  );
}

/** A modal that says it is one, and no more; it slides, and it clips. */
function New() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-open="" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          data-new=""
          style={{ position: "fixed", inset: "200px 40px", overflow: "hidden", transform: "translateY(10px)" }}
        >
          <button onClick={() => setOpen(false)}>Close it</button>
          <Figure />
        </div>
      )}
    </>
  );
}

const LAYERS: Record<string, () => ReactNode> = {
  view: View,
  sheet: () => <Sheet />,
  live: () => <Sheet live />,
  full: Full,
  new: New,
};
(window as unknown as { t: unknown }).t = {
  mount(name: string) {
    const Layer = LAYERS[name];
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        <AppRouterContext.Provider value={router as never}>
          <PathnameContext.Provider value="/test">
            <SearchParamsContext.Provider value={new URLSearchParams() as never}>
              <PathParamsContext.Provider value={{}}>
                <ProvReceiptsScope registry={registry} bounds={false}>
                  <EventPaneRoot still>
                    <Layer />
                  </EventPaneRoot>
                  <ProvInspectorLayer />
                </ProvReceiptsScope>
              </PathParamsContext.Provider>
            </SearchParamsContext.Provider>
          </PathnameContext.Provider>
        </AppRouterContext.Provider>,
      ),
    );
    provInspector.setArmed(true);
  },
  pinned: () => provInspector.getPin() != null,
};
