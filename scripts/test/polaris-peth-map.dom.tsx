// The browser entry polaris-peth-map-star.test.mjs bundles: the Polaris map
// from 0xc513…acc2's saved answer (scripts/fixtures/polaris-peth/map-c513.json),
// or with `shape2` its shape-2 rewrite, which carries the zap router's curve
// trades. `probe.render(width, shape2)` draws it in a frame of that width,
// inside a receipts scope whose registry is `probe.registry`.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PethMapTree, ReceiptRegistry } from "./polaris-peth-map.tree";
import answer from "../fixtures/polaris-peth/map-c513.json";
import answer2 from "../fixtures/polaris-peth/map-c513.shape2-synthetic.json";

const root = createRoot(document.getElementById("root")!);
const registry = new ReceiptRegistry();
(window as unknown as { probe: unknown }).probe = {
  registry,
  render(width: number, shape2 = false) {
    flushSync(() => root.render(h(PethMapTree, { answer: shape2 ? answer2 : answer, registry, width })));
  },
};
