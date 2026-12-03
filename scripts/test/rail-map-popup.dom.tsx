// The browser entry rail-map-popup.test.mjs bundles: the Liquity V2 event
// page's rail map for the fixture's wstETH Earn transaction, drawn on the
// client so a route's pop-up can open (ui-jobs 954).
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { LiquityEventMapTree } from "./rail-event-map.tree";
import { liquityRailAnswer } from "@/lib/liquity-v2/rail-map";
import json from "../fixtures/liquity-v2-rail-map/sample.json";

const tx = (json as { rows: { tx_hash: string; routes: { route: string }[] }[] }).rows.find((r) =>
  r.routes.some((x) => x.route === "earn:wstETH"),
)!.tx_hash;
createRoot(document.getElementById("root")!).render(
  h(LiquityEventMapTree, {
    address: "0xaf87a69642e9c66cae994e2a85f26498a76aa30e",
    answer: liquityRailAnswer(json),
    tx,
    branch: "wsteth",
  }),
);
