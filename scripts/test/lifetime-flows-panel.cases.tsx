// The Lifetime flows panel (F1) in the cases lifetime-flows-panel.test.mjs
// renders, on the server and in a browser, at HEAD and as recorded at
// origin/preview 01b61ad58 (fixtures/lifetime-flows/f1-before.json): the
// panel's header and collapse must draw and behave as they did before its
// header moved to components/shared/section-collapse.tsx (ui-jobs 924).
import type { ReactNode } from "react";
import { LifetimeFlowsPanel, type LifetimeFlowsPanelProps } from "@/components/shared/lifetime-flows-panel";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { createFlowFocusStore, type FlowFocusStore } from "@/lib/shared/flow-focus";

const chart = <div data-test-chart="">chart</div>;

export const CASES: Record<string, LifetimeFlowsPanelProps> = {
  "chart, keyed": { scrubber: chart, read: "done", collapseKey: "liquity-v2" },
  "chart, keyed, explanation": {
    scrubber: chart,
    read: "done",
    collapseKey: "aave-v3",
    title: "Lifetime flows",
    explanation: <p>Words.</p>,
  },
  "no chart, reading, keyed": { scrubber: null, read: "reading", collapseKey: "liquity-v2" },
  "no chart, failed, keyed": { scrubber: null, read: "failed", collapseKey: "liquity-v2" },
  "no chart, done": { scrubber: null, read: "done", collapseKey: "liquity-v2" },
  "chart, no key": { scrubber: chart, read: "done", collapseKey: null },
  "chart, key from the route": { scrubber: chart, read: "done" },
};

/** A case inside a flow-focus store, as a page with "View on chart" holds it. */
export function Case({ name, store }: { name: string; store: FlowFocusStore }): ReactNode {
  return (
    <FlowFocusContext.Provider value={{ store, model: null, events: [] }}>
      <LifetimeFlowsPanel {...CASES[name]} />
    </FlowFocusContext.Provider>
  );
}

export { createFlowFocusStore };
