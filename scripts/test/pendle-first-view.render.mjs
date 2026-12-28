// The states pendle-first-view.test.mjs reads: a Pendle position's overview
// drawn to static markup from the page's samples. Run through tsx, because the
// components import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { PendleFirstView } = await import("@/components/protocol/pendle/pendle-first-view");

const draw = (name, change = () => {}) => {
  const { market, data } = JSON.parse(readFileSync(`scripts/fixtures/pendle-position-page/${name}.json`, "utf8"));
  const p = data.positions.find((x) => x.tokens.market.address === market);
  change(p);
  const html = renderToStaticMarkup(
    React.createElement(PendleFirstView, {
      p,
      wallet: data.wallet,
      block: data.block,
      timestamp: data.timestamp,
      rows: data.timeline.filter((r) => r.market === market),
      menu: null,
    }),
  );
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;|&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");
};
const noDecimals = (p) => {
  for (const k of ["asset", "pt", "yt"]) p.tokens[k].decimals = null;
};

process.stdout.write(
  JSON.stringify({
    open: draw("sample"),
    unread: draw("unread"),
    unreadToClaim: draw("unread", (p) => {
      p.ytInterest = { sy: "5000000000000000", asset: "6100000000000000" };
    }),
    allUnread: draw("unread", (p) => {
      p.balances = { pt: null, yt: null, lp: null };
    }),
    noDecimals: draw("sample", noDecimals),
    closed: draw("closed"),
    closedEarly: draw("closed", (p) => {
      p.maturity.expired = false;
      p.tokens.expiry = 1830000000;
    }),
    closedNoDecimals: draw("closed", noDecimals),
    closedFlowsUnread: draw("closed", (p) => {
      p.flows.asset = null;
    }),
    closedInterestUnread: draw("closed", (p) => {
      p.ytInterest = { sy: null, asset: null };
      p.value.asset = { ...p.value.asset, interest: null, total: null };
    }),
  }),
);
