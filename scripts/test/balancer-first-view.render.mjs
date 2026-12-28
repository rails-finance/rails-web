// The states balancer-first-view.test.mjs reads: a Balancer V3 pool share's
// overview and Explanation drawn to static markup from the page's samples. Run
// through tsx, because the components import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { BalancerFirstView } = await import("@/components/protocol/balancer/balancer-first-view");
const { balancerExplanation, Unplaced } = await import("@/components/protocol/balancer/balancer-flows-explanation");
const { balPosition } = await import("@/lib/balancer/position");
const { balGrowth, balHistory, readingsOf } = await import("@/lib/balancer/position-events");

const { holdingUnread } = await import("@/lib/balancer/provenance");
const { balancerTable } = await import("@/components/protocol/balancer/balancer-readout");
const { balFlows } = await import("@/lib/balancer/flow-timeline");

const OTHER = `0x${"c0".repeat(20)}`;
/** The closed sample's add, held then moved by `rows` after it. */
const added = (rows) => (r) => {
  r.flows = r.flows.slice(0, 1);
  r.transfers.rows = rows.map((o, i) => ({ ...r.transfers.rows[0], order: i + 1, orderInTx: i, ...o }));
  r.past.balance = "5000000000000000000";
};

/** `change`, on an answer whose blocks above the index's reach were not read. */
const tailless = (change) => (r) => {
  change(r);
  r.tail = { from: r.transfers.throughBlock + 1, to: r.head.block, unread: "failed" };
};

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
  const history = balHistory(r);
  const c = { p, r, unplaced: history.unplaced, unsettled: history.unsettled };
  const got = read === "done" ? values : null;
  const closed = p.now.shares === 0 && !holdingUnread(c);
  const growth = read === "reading" ? null : balGrowth(r, readingsOf(history.events, got), closed);
  const receipts = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node?.props) return;
    if (node.props.info?.summary) receipts.push(node.props.info);
    if (node.type === Unplaced) walk(Unplaced(node.props));
    walk(node.props.children);
    walk(node.props.summary);
  };
  const view = BalancerFirstView({ c, events: history.events, growth, valuesRead: read, menu: null });
  Object.values(view.props).forEach((v) =>
    v && typeof v === "object" ? (v.props ? walk(v) : Object.values(v).forEach(walk)) : null,
  );
  return {
    receipts: receipts.filter((i) => /^BPT (sent|that moved)/.test(i.summary)),
    links: [...renderToStaticMarkup(view).matchAll(/\/tx\/(0x[0-9a-f]+)/g)].map((m) => m[1]),
    lastTx: history.events.at(-1)?.txHash ?? null,
    unplaced: history.unplaced,
    table: balancerTable(c).groups.map((g) => g.title),
    chart: balFlows(r, history, []).timeline != null,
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
    // Sent to an address that is not one of the pool's gauges.
    sent: draw("closed", { change: added([{ to: OTHER }]) }),
    sentTwice: draw("closed", {
      change: added([
        { to: OTHER, sharesRaw: "2500000000000000000" },
        { to: `0x${"d0".repeat(20)}`, sharesRaw: "20000000000000000000" },
      ]),
    }),
    // It left the wallet after the last block of the index's transfers.
    unplaced: draw("closed", { change: added([]) }),
    unplacedNew: draw("closed", {
      change: (r) => {
        added([])(r);
        Object.assign(r.flows[0], { sharesRaw: null, sharesWhy: "above_reach" });
      },
    }),
    removedNew: draw("closed", {
      change: (r) => Object.assign(r.flows.at(-1), { sharesRaw: null, sharesWhy: "above_reach" }),
    }),
    unplacedPart: draw("sample", {
      change: (r) => {
        r.balance = "2400000000000000000";
      },
    }),
    // A cut history whose events add up to more than is held.
    cutShort: draw("closed", {
      change: (r) => {
        added([])(r);
        r.transfers.complete = false;
      },
    }),
    pastCap: draw("closed", {
      change: (r) => {
        added([])(r);
        r.flows.push({ ...r.flows[0], kind: "remove", order: 1, sharesRaw: null, sharesWhy: "past_cap" });
      },
    }),
    // Staked, then left the gauge after the record's last block.
    leftGauge: draw("closed", {
      change: (r) => {
        added([{ to: r.gauges[0] }])(r);
      },
    }),
    // The adds and removes above the index's reach were not read: BPT the events
    // leave held, a history that ends at none, one that is cut, and none at all.
    tailLeft: draw("closed", { change: tailless(added([])) }),
    tailClosed: draw("closed", { change: tailless(() => {}) }),
    tailCut: draw("closed", {
      change: tailless((r) => {
        r.transfers.complete = false;
      }),
    }),
    tailNone: draw("closed", {
      change: tailless((r) => {
        r.flows = [];
        r.transfers.rows = [];
      }),
    }),
    tailOpen: draw("sample", { change: tailless(() => {}) }),
    tailRead: draw("sample", {
      change: (r) => {
        r.tail = { from: r.transfers.throughBlock + 1, to: r.head.block };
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
