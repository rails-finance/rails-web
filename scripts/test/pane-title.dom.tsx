// The browser entry pane-title.test.mjs bundles: a group's row beside the
// panel, selected, one card for each way its row states its word.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { SpineViewProvider } from "@/components/shared/mobile-spine";
import { TimelineRunCard, type TimelineRunCardProps } from "@/components/shared/timeline-run-card";

const FROM = 1_758_153_600;
const base = { count: 16, firstTimestamp: FROM, lastTimestamp: FROM + 3600 };
const sums = [
  { verb: "Repaid", value: 1200, symbol: "GHO", provWhat: "Debt repaid" },
  { verb: "Withdrew", value: 2, symbol: "WETH", provWhat: "Collateral withdrawn" },
];
const GROUPS: Record<string, TimelineRunCardProps> = {
  // Its word is the row's pill.
  "16 redemptions": { ...base, memberNoun: "redemption", kindWord: "Redemptions", aggregates: sums },
  // A group the server names, its events not on the page.
  "Repayment + withdrawal": {
    ...base,
    memberNoun: "transaction",
    kindWord: "Repayment + withdrawal",
    groupWord: "Repayment + withdrawal",
    lead: h("span", null, "Repayment + withdrawal"),
    spineIcon: "none",
    tone: "neutral",
    folder: true,
    aggregates: sums,
    onOpen: () => {},
  },
  "16 transfers": { ...base, memberNoun: "transfer", spineIcon: "custody", tone: "neutral" },
  "15 transfers and 1 liquidation fee": {
    ...{ ...base, memberNoun: "transfer", spineIcon: "custody", tone: "neutral" },
    named: { n: 15, also: { n: 1, noun: "liquidation fee" }, other: 0 },
  },
  // Nothing summed.
  "16 rate changes": { ...base, memberNoun: "rate change", spineIcon: "none", tone: "neutral" },
};

let pane: EventPane | null = null;
function Take({ children }: { children: ReactNode }) {
  pane = useEventPane();
  return children;
}
(window as unknown as { t: unknown }).t = {
  words: Object.keys(GROUPS),
  mount: (word: string) =>
    createRoot(document.getElementById("root")!).render(
      h(EventPaneRoot, null, h(SpineViewProvider, null, h(Take, null, h(TimelineRunCard, GROUPS[word]))), h("h3")),
    ),
  select: () =>
    pane?.set({
      card: document.querySelector("[data-pane-card]")!.getAttribute("data-pane-card"),
      slots: { ...pane.get().slots, title: document.querySelector("h3") },
    }),
  title: () => document.querySelector("h3")!.textContent,
};
