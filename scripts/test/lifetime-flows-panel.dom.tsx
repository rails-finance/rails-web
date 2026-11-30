// The browser entry lifetime-flows-panel.test.mjs bundles: mounts one F1
// case on `#root` and exposes its flow-focus store, for the toggle, the
// stored-closed restore and "View on chart". `mountWatched` mounts the way a
// page does (no flushSync) and records the toggle's state at the first commit
// that drew it: a MutationObserver's callback runs before the browser paints.
// A toggle that never draws resolves nulls after two seconds, so the test fails
// in place of hanging.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { Case, createFlowFocusStore } from "./lifetime-flows-panel.cases";

type Frame = { expanded: string | null; collapsed: string | null };

const store = createFlowFocusStore();
(window as unknown as { f1: unknown }).f1 = {
  mount(name: string) {
    const root = createRoot(document.getElementById("root")!);
    flushSync(() => root.render(h(Case, { name, store })));
  },
  mountWatched(name: string): Promise<Frame> {
    const el = document.getElementById("root")!;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        seen.disconnect();
        resolve({ expanded: null, collapsed: null });
      }, 2000);
      const seen = new MutationObserver(() => {
        const toggle = el.querySelector("[data-flows-toggle]");
        if (!toggle) return;
        seen.disconnect();
        clearTimeout(timer);
        resolve({
          expanded: toggle.getAttribute("aria-expanded"),
          collapsed: el.querySelector("[data-flows-collapse-key]")?.getAttribute("data-flows-collapsed") ?? null,
        });
      });
      seen.observe(el, { childList: true, subtree: true, attributes: true });
      createRoot(el).render(h(Case, { name, store }));
    });
  },
  viewOnChart() {
    store.set({ move: { ts: 1700000000, n: (store.get().move?.n ?? 0) + 1 } });
  },
};
