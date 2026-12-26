// The browser entry standing-more.test.mjs bundles: the flows panel beside a
// pane, with a summary that mounts, unmounts and mounts again after it.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, StandingSlot } from "@/components/shared/event-pane";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { StandingMore } from "@/components/shared/standing-more";

/** The summary's key, or null where it is not mounted. */
let setSummary: (key: string | null) => void = () => {};
function Page({ first }: { first: string | null }) {
  const [key, set] = useState(first);
  setSummary = set;
  return h(
    "div",
    null,
    h(LifetimeFlowsPanel, {
      scrubber: null,
      read: "reading",
      explanation: h("p", null, "The position in full."),
      againstHolding: { off: true } as never,
      collapseKey: null,
    }),
    key != null && h("p", { key, "data-summary": key }, "It holds 1 WETH.", h(StandingMore)),
    h(StandingSlot),
  );
}

(window as unknown as { t: unknown }).t = {
  mount(first: string | null) {
    createRoot(document.getElementById("root")!).render(h(EventPaneRoot, null, h(Page, { first })));
  },
  summary(key: string | null) {
    flushSync(() => setSummary(key));
  },
  read() {
    const all = [...document.querySelectorAll<HTMLElement>('button[aria-label$="about this position"]')];
    const slot = document.querySelector('[data-pane-slot="standing"]');
    const body = [...(slot?.querySelectorAll("p") ?? [])].find((p) => p.textContent === "The position in full.");
    return {
      buttons: all.map((b) => [b.textContent, b.closest("[data-summary]")?.getAttribute("data-summary") ?? null]),
      summary: document.querySelector("[data-summary]")?.textContent ?? null,
      shown: !!body && body.getClientRects().length > 0,
    };
  },
};
