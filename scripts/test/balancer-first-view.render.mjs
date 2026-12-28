// The states balancer-first-view.test.mjs reads: a Balancer V3 pool share's
// overview and Explanation drawn to static markup from the page's samples. Run
// through tsx, because the components import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { BalancerFirstView } = await import("@/components/protocol/balancer/balancer-first-view");
const { balancerExplanation } = await import("@/components/protocol/balancer/balancer-flows-explanation");
const { balPosition } = await import("@/lib/balancer/position");
const { balGrowth, balHistory, readingsOf } = await import("@/lib/balancer/position-events");

const text = (node) =>
  renderToStaticMarkup(node)
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;|&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");

const draw = (name, { read = "done", change = () => {} } = {}) => {
  const { position: r, values } = JSON.parse(
    readFileSync(`scripts/fixtures/balancer-position-page/${name}.json`, "utf8"),
  );
  change(r);
  const p = balPosition(r);
  const c = { p, r };
  const history = balHistory(r);
  const got = read === "done" ? values : null;
  const growth = read === "reading" ? null : balGrowth(r, readingsOf(history.events, got), p.now.shares === 0);
  return {
    view: text(
      React.createElement(BalancerFirstView, { c, events: history.events, growth, valuesRead: read, menu: null }),
    ),
    explained: text(balancerExplanation(c, history, growth, { values: got, read })),
  };
};

process.stdout.write(
  JSON.stringify({
    open: draw("sample"),
    reading: draw("sample", { read: "reading" }),
    failed: draw("sample", { read: "failed" }),
    many: draw("many"),
    closed: draw("closed"),
    closedFailed: draw("closed", { read: "failed" }),
    gaps: draw("gaps", { read: "failed" }),
    allStaked: draw("sample", {
      change: (r) => {
        r.balance = "0";
      },
    }),
    cut: draw("closed", {
      change: (r) => {
        r.flows = [];
        r.transfers.complete = false;
      },
    }),
    never: draw("closed", {
      change: (r) => {
        r.flows = [];
        r.transfers.rows = [];
      },
    }),
  }),
);
