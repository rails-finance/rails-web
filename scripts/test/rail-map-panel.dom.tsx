// The browser entry rail-map-popup.test.mjs bundles for a group's map in
// its panel (ui-jobs 965): the delegated Liquity V2 fixture's WETH branch,
// where the details inside the zone keep their pop-ups and modals.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { LiquityRailFamilyTree } from "./liquity-v2-rail-map.tree";
import { delegated, LQ } from "./rail-map-delegated.fixture";

createRoot(document.getElementById("root")!).render(
  h(
    "div",
    { "data-case": "delegatedWeth" },
    h(LiquityRailFamilyTree, { address: LQ, answer: delegated, branch: "weth" }),
  ),
);
