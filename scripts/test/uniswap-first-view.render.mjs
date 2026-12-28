// The states uniswap-first-view.test.mjs reads: a Uniswap position's overview
// drawn to static markup from the page's samples. Run through tsx, because the
// components import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { UniswapFirstView } = await import("@/components/protocol/uniswap/uniswap-first-view");
const { poolPosition } = await import("@/lib/uniswap/position");
const { uniHistory } = await import("@/lib/uniswap/position-events");

const draw = (name, change = () => {}) => {
  const r = JSON.parse(readFileSync(`scripts/fixtures/uniswap-position-page/${name}.json`, "utf8"));
  change(r);
  const p = poolPosition(r);
  const events = uniHistory(r).events;
  return renderToStaticMarkup(React.createElement(UniswapFirstView, { c: { p, r }, events, menu: null }))
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;|&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");
};

process.stdout.write(
  JSON.stringify({
    open: draw("sample"),
    out: draw("out"),
    hook: draw("hook"),
    closed: draw("closed"),
    closedFeesUnknown: draw("hook", (r) => {
      r.liquidity = "0";
      const last = r.history.decrease.at(-1);
      for (const x of Object.values(r.history).flat())
        if (x.order === last.order) Object.assign(x.v4, { feesSplit: "unknown", fees0: null, fees1: null });
    }),
  }),
);
