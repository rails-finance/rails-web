// The states uniswap-first-view.test.mjs reads: a Uniswap position's overview
// drawn to static markup from the page's samples. Run through tsx, because the
// components import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { UniswapFirstView } = await import("@/components/protocol/uniswap/uniswap-first-view");
const { uniswapExplanation } = await import("@/components/protocol/uniswap/uniswap-flows-explanation");
const { poolPosition } = await import("@/lib/uniswap/position");
const { uniHistory } = await import("@/lib/uniswap/position-events");

const { lastHeldBy } = await import("@/components/protocol/uniswap/last-held-by");

const context = (name) => {
  const r = JSON.parse(readFileSync(`scripts/fixtures/uniswap-position-page/${name}.json`, "utf8"));
  return { p: poolPosition(r), r };
};
const draw = (name, change = () => {}) => {
  const r = JSON.parse(readFileSync(`scripts/fixtures/uniswap-position-page/${name}.json`, "utf8"));
  change(r);
  const p = poolPosition(r);
  const history = uniHistory(r);
  return words(React.createElement(UniswapFirstView, { c: { p, r }, history, menu: null }));
};
const words = (node) =>
  renderToStaticMarkup(node)
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;|&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");

/** The newest blocks not read: the history, less what `cut` takes off it, is the index's. */
const unreadTail =
  (cut = () => {}) =>
  (r) => {
    cut(r);
    const through = r.head.block - 10;
    Object.assign(r, {
      source: "sieve",
      checkpoint: { block: through, updatedAt: "2026-12-28T00:00:00Z", ageSeconds: 60 },
      tail: { from: through + 1, to: r.head.block, unread: "failed" },
      archivedHistory: r.history,
      history: null,
    });
  };
/** The last withdrawal and its collection happened in the blocks not read. */
const lastOutUnread = (r) => {
  r.history.decrease.pop();
  r.history.collect.pop();
};
const explained = (name, change) => {
  const r = JSON.parse(readFileSync(`scripts/fixtures/uniswap-position-page/${name}.json`, "utf8"));
  change(r);
  return words(uniswapExplanation({ p: poolPosition(r), r }, uniHistory(r)));
};

process.stdout.write(
  JSON.stringify({
    open: draw("sample"),
    out: draw("out"),
    hook: draw("hook"),
    closed: draw("closed"),
    burned: draw("burned"),
    burnedV3: draw("burned-v3"),
    burnedV3Heading: words(lastHeldBy(context("burned-v3"))),
    burnedHeading: words(lastHeldBy(context("burned"))),
    closedHeading: lastHeldBy(context("closed")) ?? null,
    tailOpen: draw("sample", unreadTail()),
    tailHook: draw("hook", unreadTail()),
    tailClosed: draw("closed", unreadTail()),
    tailClosedShort: draw("closed", unreadTail(lastOutUnread)),
    tailExplained: explained("sample", unreadTail()),
    tailClosedExplained: explained("closed", unreadTail(lastOutUnread)),
    // A collection alone in the blocks not read leaves the liquidity as it was.
    tailOpenCollectUnread: draw(
      "sample",
      unreadTail((r) => r.history.collect.pop()),
    ),
    tailOpenCollectExplained: explained(
      "sample",
      unreadTail((r) => r.history.collect.pop()),
    ),
    tailCollectUnread: draw(
      "closed",
      unreadTail((r) => r.history.collect.pop()),
    ),
    closedFeesUnknown: draw("hook", (r) => {
      r.liquidity = "0";
      const last = r.history.decrease.at(-1);
      for (const x of Object.values(r.history).flat())
        if (x.order === last.order) Object.assign(x.v4, { feesSplit: "unknown", fees0: null, fees1: null });
    }),
  }),
);
