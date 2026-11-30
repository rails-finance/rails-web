// The browser entry section-collapse.test.mjs bundles: one section that
// collapses under key "t" and opens on a rising ask count (useOpenOnAsk), as
// the pETH page's map does on "Show on the map". `probe.render(asks)` draws
// it with that count; `probe.render(null)` unmounts it.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { SectionCollapseToggle, useOpenOnAsk, useSectionCollapse } from "@/components/shared/section-collapse";

function Probe({ asks }: { asks: number }) {
  const { collapsed, set, sectionAttrs } = useSectionCollapse("t");
  useOpenOnAsk(asks, "t", () => set(false));
  return h(
    "section",
    sectionAttrs,
    h(SectionCollapseToggle, { title: "Probe", collapsed, bodyId: "probe-body", onToggle: () => set(!collapsed) }),
    h("div", { id: "probe-body", "data-flows-body": "" }, "body"),
  );
}

const root = createRoot(document.getElementById("root")!);
(window as unknown as { probe: unknown }).probe = {
  render(asks: number | null) {
    flushSync(() => root.render(asks == null ? null : h(Probe, { asks })));
  },
};
