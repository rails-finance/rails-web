// The browser entry whats-in-total.test.mjs bundles: a segment's tip in its
// popover, over the day rows of a SparkLend account that holds USDG with no
// recent price.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { FlowPanelShell, SegmentTipBody } from "@/components/shared/lifetime-flows-tip";
import { sparkFlowSeriesTimeline } from "@/lib/spark/flows-timeline";
import { assetsAt, buildFlowModel, stateAt } from "@/lib/shared/flows-timeline";
import sample from "../fixtures/spark-position-page/left-out.json";

const model = buildFlowModel(sparkFlowSeriesTimeline(sample.flows as never, null, undefined)!)!;

(window as unknown as { t: unknown }).t = {
  /** The tip of the collateral's segment of this fill, at the last event's day. */
  draw(fill: string) {
    const stop = model.liveStop - 1;
    const st = stateAt(model, stop).collateral;
    const el = document.createElement("section");
    document.getElementById("root")!.replaceChildren(el);
    flushSync(() =>
      createRoot(el).render(
        h(
          FlowPanelShell,
          { label: "tip", anchor: () => el, onClose() {}, focusOnOpen: false, width: 260 } as never,
          h(SegmentTipBody, {
            side: "collateral",
            seg: st.bar.find((s) => s.fill === fill)!,
            st,
            held: assetsAt(model, stop).held.filter((x) => x.side === "collateral"),
            when: "that day",
            isLive: false,
            daily: model.daily,
            swatch: () => null,
            words: { rest: "Market move and interest" },
          }),
        ),
      ),
    );
  },
};
