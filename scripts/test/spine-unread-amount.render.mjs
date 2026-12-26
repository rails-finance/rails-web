// Run by scripts/test/spine-unread-amount.test.mjs through tsx: a timeline
// row's spine with one token's decimals not read, in each way it states an
// amount. Prints the markup as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SpineColumn } from "@/components/shared/spine-column";
import { InUnreadRow } from "./spine-flank-caption.providers.tsx";

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const draw = (props, tokens) => renderToStaticMarkup(h(InUnreadRow, { tokens }, h(SpineColumn, props)));
const token = (value, direction) => ({ symbol: "WETH", address: WETH, value, direction });
const dai = { symbol: "DAI", value: 700, direction: "right" };
const pill = { words: "Withdrew" };
const CASES = {
  left: { tokens: [token(2.5, "left"), dai] },
  right: { tokens: [token(2.5, "right")] },
  pill: { tokens: [token(2.5, "left"), dai], pill },
  warning: {
    icon: "warning",
    warningLegs: [
      { symbol: "WETH", address: WETH, value: 2.5, direction: "left" },
      { symbol: "DAI", value: 700, direction: "right" },
    ],
  },
  swap: {
    icon: "swap",
    swapLegs: [
      { symbol: "WETH", address: WETH, value: 2.5 },
      { symbol: "DAI", value: 700 },
    ],
  },
};
CASES.warningPill = { ...CASES.warning, pill };
const unread = (more) => [{ address: WETH, label: "WETH", ...more }];
process.stdout.write(
  JSON.stringify({
    rows: Object.fromEntries(Object.entries(CASES).map(([k, p]) => [k, { read: draw(p), unread: draw(p, unread()) }])),
    nothing: draw({ tokens: [token(0, "left")] }, unread()),
    stated: draw(CASES.right, unread({ noDecimals: true })),
  }),
);
