// The browser entry copy-prose.test.mjs bundles: the copy button under an
// event's sentences in the pane, in the learn-more panel and under a summary.
import { createElement as h, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AssetAmount } from "@/components/shared/asset-amount";
import { CopyProse } from "@/components/shared/copy-prose";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { InSentence } from "@/components/shared/in-sentence";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { StandingWait } from "@/components/shared/lifetime-flows-panel";
import { LearnMoreModal } from "@/components/shared/learn-more-modal";
import { EventCaptionContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { RevealTip } from "@/components/shared/reveal-tip";
import { ProseExplainer } from "@/lib/shared/explainer-prose";

const weth = h(AssetAmount, { value: 1234.5678, symbol: "WETH", iconSize: 16 });
const tip = h(RevealTip, { tip: "The exact figure is 0.0123", label: "1.23 percent", open: true, children: "1.23%" });
const icon = h("span", null, h("svg", { width: 12, height: 12 }, h("title", null, "Drawn mark")), "the pool");

const slots = (explainer: ReactNode) =>
  ({
    spine: { icon: "none" },
    head: { row: h("span", null, "Row") },
    caption: "",
    cells: { none: "no figures" },
    ledgers: { none: "none", standard: "S129" },
    explainer: { body: explainer },
    learnMore: { none: "none", standard: "S132" },
  }) as unknown as EventCardSlots;
const row = (kind: string, explainer: ReactNode) =>
  h(
    EventCaptionContext.Provider,
    { value: { kind, ts: 1_789_913_100 } as never },
    h(EventCard, { avatar: null, slots: slots(explainer) } as never),
  );

let pane: EventPane | null = null;
function Seat() {
  pane = useEventPane();
  return h("div", { id: "pane", style: { width: 320 } }, h("h2", { id: "title" }), h("div", { id: "body" }));
}

function Summary({ children, note, more }: { children?: ReactNode; note?: ReactNode; more?: ReactNode }) {
  const prose = useRef<HTMLDivElement>(null);
  return h(
    "div",
    { style: { width: 320 } },
    h("div", { ref: prose }, h("p", null, h(InSentence, null, children)), note, more),
    h(CopyProse, { prose }),
  );
}

const root = createRoot(document.getElementById("root")!);
(window as unknown as { t: unknown }).t = {
  event() {
    root.render(
      h(
        EventPaneRoot,
        null,
        h(
          SpineViewProvider,
          null,
          row(
            "Deposit",
            h(ProseExplainer, {
              items: [
                h("span", null, "The wallet added ", weth, " to ", icon, ". The rate was ", tip, " a year."),
                "Fees went to the vault.",
              ],
            }),
          ),
          row("Transfer", h("p", null, "What happened.")),
          h(Seat),
        ),
      ),
    );
  },
  select(i: number) {
    pane!.set({
      tab: "figures",
      eventSeen: true,
      card: document.querySelectorAll("[data-pane-card]")[i].getAttribute("data-pane-card")!,
      slots: { title: document.getElementById("title"), explanation: document.getElementById("body") },
    });
  },
  panel() {
    root.render(
      h(LearnMoreModal, {
        onClose: () => {},
        content: {
          title: "How a deposit works",
          intro: "A deposit adds collateral. It costs 0.5% at most.",
          stepsHeading: "How it works",
          steps: ["The pool takes the tokens.", "The position grows."],
          detailsHeading: "What can change",
          details: [{ bold: "Rate", text: "It moves each day." }],
          links: [{ label: "f(x) docs", url: "https://example.com/docs" }],
        },
      }),
    );
  },
  summary() {
    const seat = document.createElement("span");
    root.render(
      h(
        Summary,
        {
          more: h(ProvenanceInfoTabs, {
            moreAt: seat,
            explanation: h(
              "section",
              null,
              h("h4", null, "Lifetime"),
              h("ul", null, h("li", null, "It opened in May.")),
              h("p", null, h("a", { href: "/info" }, "How the pool works")),
            ),
            learnMore: { title: "How it works", intro: "It works." },
          }),
        },
        "This position holds ",
        weth,
        ". It owes nothing.",
      ),
    );
  },
  /** The part under More, by where its read stands: `standing` where More is
   *  read when it is opened, or the flows' read with some of its words drawn. */
  more(read: string, standing: boolean, note = false) {
    root.render(
      h(
        Summary,
        {
          note: note && h(StandingWait, { read: "failed", ask: () => {} }),
          more: h(
            "div",
            { "data-more-pane": "", ...(standing || read === "done" ? {} : { "data-flows-out": read }) },
            standing && read !== "done"
              ? h(StandingWait, { read: read as never, ask: () => ((window as unknown as { asks: number }).asks = 1) })
              : h("p", null, "It opened in May."),
          ),
        },
        "This position holds ",
        weth,
        ".",
      ),
    );
  },
  pending: () => root.render(h(Summary, null, h("span", { className: "block", "data-first-view-pending": "" }))),
  line: () => root.render(h(Summary, null, "It holds nothing.")),
};
