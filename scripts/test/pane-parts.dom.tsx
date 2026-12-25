// The browser entry pane-parts.test.mjs bundles: a row with a whole sheet, a
// row with no figures and a group with none, beside one panel.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { EventPaneRoot, useEventPane, useFigureTab, type EventPane } from "@/components/shared/event-pane";
import { EventCaptionContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { TimelineRunCard } from "@/components/shared/timeline-run-card";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";

const side = (s: "collateral" | "debt") => ({
  side: s,
  icons: ["WETH"],
  carry: [],
  rows: [{ key: "event", label: "Added", amount: { text: "1", symbol: "WETH" } }],
  total: { text: "$10" },
});
const slots = (more: Partial<EventCardSlots>) =>
  ({
    spine: { icon: "none" },
    head: { row: h("span", null, "Row") },
    caption: "",
    cells: { none: "no figures" },
    ledgers: { none: "none", standard: "S129" },
    explainer: h("p", null, "What happened."),
    learnMore: { none: "none", standard: "S132" },
    ...more,
  }) as unknown as EventCardSlots;
const sheet = {
  sides: [side("collateral"), side("debt")],
  panels: [{ panel: "risk", rows: [{ key: "ltv", label: "LTV", value: { text: "50%" } }] }],
};
/** Balances the row states, with no dollar read for either side. */
const unpriced = {
  sides: [
    {
      ...side("collateral"),
      icons: ["wstETH", "USDC"],
      assets: [
        { key: "a", label: "wstETH", amount: { text: "46.003", symbol: "wstETH" } },
        { key: "b", label: "USDC", amount: { text: "25,000", symbol: "USDC" } },
      ],
      total: { none: "Dollar total not read" },
    },
    { ...side("debt"), totalAmount: { text: "71,606", symbol: "USDS" }, total: { none: "Dollar total not read" } },
  ],
  panels: [],
};
const row = (more: Partial<EventCardSlots>) =>
  h(
    EventCaptionContext.Provider,
    { value: { kind: "Event", ts: 1 } as never },
    h(EventCard, { avatar: null, slots: slots(more) } as never),
  );
const FROM = 1_758_153_600;

let pane: EventPane | null = null;
function Take({ children }: { children: ReactNode }) {
  pane = useEventPane();
  return h("div", { "data-tab": useFigureTab() ?? "" }, children);
}
const cards = () => [...document.querySelectorAll("[data-pane-card]")].map((c) => c.getAttribute("data-pane-card")!);
(window as unknown as { t: unknown }).t = {
  mount() {
    createRoot(document.getElementById("root")!).render(
      h(
        EventPaneRoot,
        null,
        h(
          SpineViewProvider,
          null,
          h(
            Take,
            null,
            row({ sheet: sheet as never }),
            row({}),
            row({ sheet: unpriced as never }),
            h(TimelineRunCard, {
              count: 3,
              firstTimestamp: FROM,
              lastTimestamp: FROM + 3600,
              memberNoun: "transfer",
              spineIcon: "custody",
              tone: "neutral",
            }),
          ),
        ),
        h("b"),
      ),
    );
  },
  async select(i: number, tab?: string) {
    flushSync(() =>
      pane!.set({
        tab: "figures",
        eventSeen: true,
        card: cards()[i],
        figureParts: FIGURE_PARTS,
        ...(tab ? { figureTab: tab as never } : {}),
        slots: { figures: document.querySelector("b") },
      }),
    );
    await new Promise((done) => setTimeout(done, 50));
    return {
      held: pane!.get().figureHeld,
      stands: document.querySelector("[data-tab]")!.getAttribute("data-tab"),
      text: document.querySelector("b")!.textContent,
    };
  },
};
