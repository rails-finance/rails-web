// The browser entry event-notes-edge.test.mjs bundles: three events beside one
// panel, each with a line under its figures. A sheet of one side, a sheet of
// two sides, and cells.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { StatNotes } from "@/components/shared/chain-truth-cells";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { EventCaptionContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";

const side = (s: "collateral" | "debt") => ({
  side: s,
  icons: ["USDC"],
  carry: [],
  rows: [{ key: "event", label: "Deposited", amount: { text: "1", symbol: "USDC" } }],
  total: { text: "$10" },
});
const row = (figures: object) =>
  h(
    EventCaptionContext.Provider,
    { value: { kind: "Event", ts: 1 } as never },
    h(EventCard, {
      avatar: null,
      slots: {
        spine: { icon: "none" },
        head: { row: h("span", null, "Row") },
        caption: "",
        ledgers: { none: "none", standard: "S129" },
        explainer: h("p", null, "What happened."),
        learnMore: { none: "none", standard: "S132" },
        notes: h(StatNotes, { stats: [{ label: "Rate at this event", value: "1.19", symbol: "USDC" }] as never }),
        ...figures,
      } as unknown as EventCardSlots,
    } as never),
  );

let pane: EventPane | null = null;
function Take() {
  pane = useEventPane();
  return null;
}
(window as unknown as { t: unknown }).t = {
  mount() {
    createRoot(document.getElementById("root")!).render(
      h(
        EventPaneRoot,
        null,
        h(Take),
        h(
          SpineViewProvider,
          null,
          row({ cells: { none: "none" }, sheet: { sides: [side("collateral")], panels: [] } }),
          row({ cells: { none: "none" }, sheet: { sides: [side("collateral"), side("debt")], panels: [] } }),
          row({ cells: [{ key: "a", kind: "stat", label: "Pool claim", value: { text: "1" }, after: { text: "1" } }] }),
        ),
        h("div", { "data-event-pane": "", style: { padding: 20 } }),
      ),
    );
  },
  async select(i: number, tabs: boolean) {
    flushSync(() =>
      pane!.set({
        tab: "figures",
        eventSeen: true,
        card: [...document.querySelectorAll("[data-pane-card]")][i].getAttribute("data-pane-card")!,
        figureParts: tabs ? FIGURE_PARTS : null,
        slots: { figures: document.querySelector("[data-event-pane]") },
      } as never),
    );
    await new Promise((done) => setTimeout(done, 50));
    const left = (el: Element | null) => {
      if (!el) return null;
      const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
      const range = document.createRange();
      range.selectNodeContents(words!);
      return Math.round(range.getBoundingClientRect().left);
    };
    const box = document.querySelector("[data-event-pane]")!;
    return {
      // A cell is a box: the line starts at its edge.
      figures:
        left(box.querySelector("[data-sheet-side] h3")) ??
        left(box.querySelector("[data-sheet]")) ??
        Math.round(box.querySelector(".grid > *")!.getBoundingClientRect().left),
      line: left(box.querySelector("[data-event-note]")),
      framed: box.querySelector("[data-event-note]")?.closest("[data-under-topline]") != null,
    };
  },
};
