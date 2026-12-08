// The browser entry rail-map-popup.test.mjs bundles for the gathered stub
// on a zoneless family's overview: the Liquity V2 fixture's overview, whose
// rETH branch is gathered into the stub until its "+" opens it.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { LiquityRailFamilyTree } from "./liquity-v2-rail-map.tree";
import { liquityRailAnswer } from "@/lib/liquity-v2/rail-map";
import { LQ } from "./rail-map-delegated.fixture";
import json from "../fixtures/liquity-v2-rail-map/sample.json";

createRoot(document.getElementById("root")!).render(
  h("div", { "data-case": "sample" }, h(LiquityRailFamilyTree, { address: LQ, answer: liquityRailAnswer(json) })),
);
