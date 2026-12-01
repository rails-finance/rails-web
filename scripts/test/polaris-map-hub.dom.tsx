// The browser entry polaris-map-hub.test.mjs bundles: the Polaris map page
// for 0xc513…acc2 from its composed answer. `probe.render(width)` draws it in
// a frame of that width; `probe.inspector` is the page's provenance
// inspector.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { MapPageTree } from "./polaris-map-hub.tree";
import { provInspector } from "@/components/shared/provenance";
import { composeHubAnswer, C513_TOKENS } from "./polaris-map-hub.fixture.mjs";
import answer from "../fixtures/polaris-peth/map-c513.shape2-synthetic.json";
import moves from "../fixtures/polaris-peth/moves-server-1ba3b480.json";
import hub from "../fixtures/polaris-peth/hub-server-f7280c4e.json";

const root = createRoot(document.getElementById("root")!);
const composed = composeHubAnswer(answer, moves, hub, "map-c513", C513_TOKENS);
(window as unknown as { probe: unknown }).probe = {
  inspector: provInspector,
  render(width: number) {
    flushSync(() => root.render(h(MapPageTree, { answer: composed, width })));
  },
};
