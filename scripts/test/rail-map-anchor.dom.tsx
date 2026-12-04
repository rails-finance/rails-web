// The browser entry rail-map-popup.test.mjs bundles for anchoring (ui-jobs
// 957): the Polaris map page's overview for 0xc513…acc2, drawn on the
// client so a station's pop-up can open beside it.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { RailPageTree } from "./polaris-rail-map.tree";
import { composeHubAnswer } from "./polaris-map-hub.fixture.mjs";
import map from "../fixtures/polaris-peth/map-c513.shape2-synthetic.json";
import moves from "../fixtures/polaris-peth/moves-server-1ba3b480.json";
import hub from "../fixtures/polaris-peth/hub-server-f7280c4e.json";
import { provInspector } from "@/components/shared/provenance";

// The receipt store, so a test can stand in for a pinned receipt.
(window as unknown as { __prov: typeof provInspector }).__prov = provInspector;

createRoot(document.getElementById("root")!).render(
  h(RailPageTree, {
    address: "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2",
    answer: composeHubAnswer(map, moves, hub, "map-c513"),
  }),
);
