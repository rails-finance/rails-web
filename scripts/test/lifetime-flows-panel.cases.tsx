// The Lifetime flows panel (F1) in the cases lifetime-flows-panel.test.mjs
// renders, on the server and in a browser, at HEAD and as recorded at
// origin/preview 01b61ad58 (fixtures/lifetime-flows/f1-before.json): the
// panel's header and collapse must draw and behave as they did before its
// header moved to components/shared/section-collapse.tsx (ui-jobs 924).
// A case in ROUTES renders under that pathname: Next's PathnameContext, which
// `usePathname()` reads, is provided here as the app router would, so the
// panel derives its collapse key from the route.
import type { ReactNode } from "react";
// Next exports PathnameContext from no public path; recheck this import on a Next upgrade.
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LifetimeFlowsPanel, type LifetimeFlowsPanelProps } from "@/components/shared/lifetime-flows-panel";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { createFlowFocusStore, type FlowFocusStore } from "@/lib/shared/flow-focus";

const chart = <div data-test-chart="">chart</div>;

export const CASES: Record<string, LifetimeFlowsPanelProps> = {
  "chart, keyed": { againstHolding: undefined, scrubber: chart, read: "done", collapseKey: "liquity-v2" },
  "chart, keyed, explanation": {
    againstHolding: undefined,
    scrubber: chart,
    read: "done",
    collapseKey: "aave-v3",
    title: "Lifetime flows",
    explanation: <p>Words.</p>,
  },
  "no chart, reading, keyed": { againstHolding: undefined, scrubber: null, read: "reading", collapseKey: "liquity-v2" },
  "no chart, failed, keyed": { againstHolding: undefined, scrubber: null, read: "failed", collapseKey: "liquity-v2" },
  "no chart, done": { againstHolding: undefined, scrubber: null, read: "done", collapseKey: "liquity-v2" },
  "chart, no key": { againstHolding: undefined, scrubber: chart, read: "done", collapseKey: null },
  "chart, key from the route": { againstHolding: undefined, scrubber: chart, read: "done" },
};

/** The pathname a case renders under (none: `usePathname()` answers null).
 *  A Liquity V2 trove route, so the key is the roster id "liquity". */
export const ROUTES: Record<string, string> = {
  "chart, key from the route": "/ethereum/liquity-v2/0x0000000000000000000000000000000000000001/1",
};

/** A case inside a flow-focus store, as a page with "View on chart" holds it. */
export function Case({ name, store }: { name: string; store: FlowFocusStore }): ReactNode {
  return (
    <PathnameContext.Provider value={ROUTES[name] ?? null}>
      <FlowFocusContext.Provider value={{ store, model: null, events: [] }}>
        <LifetimeFlowsPanel {...CASES[name]} />
      </FlowFocusContext.Provider>
    </PathnameContext.Provider>
  );
}

export { createFlowFocusStore };
