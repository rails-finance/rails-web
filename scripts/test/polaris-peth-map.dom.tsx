// The browser entry polaris-peth-map-star.test.mjs bundles: the Polaris map
// from 0xc513…acc2's saved answer (scripts/fixtures/polaris-peth/map-c513.json).
// `probe.render(width)` draws it in a frame of that width, inside a receipts
// scope whose registry is `probe.registry`.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PethMapTree, ReceiptRegistry } from "./polaris-peth-map.tree";
import answer from "../fixtures/polaris-peth/map-c513.json";

const root = createRoot(document.getElementById("root")!);
const registry = new ReceiptRegistry();
(window as unknown as { probe: unknown }).probe = {
  registry,
  render(width: number) {
    flushSync(() => root.render(h(PethMapTree, { answer, registry, width })));
  },
};
