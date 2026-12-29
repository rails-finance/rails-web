// Run by scripts/test/spine-quiet-node.test.mjs through tsx: renders each
// quiet row's spine server-side and prints the markup as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpineColumn } from "@/components/shared/spine-column";

const CASES = {
  rateFell: { icon: "market", rateSpan: [5.5, 5.12], rateTone: "formula" },
  rateHeld: { icon: "market" },
  terms: { icon: "market", noteGlyph: "terms" },
  share: { icon: "market", noteGlyph: "share", tokens: [{ symbol: "USDC", direction: "right", value: 1234 }] },
  change: { icon: "protocol-change", actor: "governance" },
  changeUp: { icon: "protocol-change", actor: "governance", iconDirection: "up" },
  cooldown: { icon: "cooldown", flankText: "6d 14h" },
  window: { icon: "live-window" },
  bare: { icon: "market", bare: true },
};
process.stdout.write(
  JSON.stringify(
    Object.fromEntries(
      Object.entries(CASES).map(([k, c]) => [k, renderToStaticMarkup(h(SpineColumn, { isLast: false, ...c }))]),
    ),
  ),
);
