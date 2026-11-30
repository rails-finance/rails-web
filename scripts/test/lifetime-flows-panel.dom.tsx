// The browser entry lifetime-flows-panel.test.mjs bundles: mounts one F1
// case on `#root` and exposes its flow-focus store, for the toggle, the
// stored-closed restore and "View on chart".
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Case, createFlowFocusStore } from "./lifetime-flows-panel.cases";

const store = createFlowFocusStore();
(window as unknown as { f1: unknown }).f1 = {
  mount(name: string) {
    const root = createRoot(document.getElementById("root")!);
    flushSync(() => root.render(h(Case, { name, store })));
  },
  viewOnChart() {
    store.set({ move: { ts: 1700000000, n: (store.get().move?.n ?? 0) + 1 } });
  },
};
