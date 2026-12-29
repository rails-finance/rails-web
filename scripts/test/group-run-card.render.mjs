// Run by scripts/test/group-run-card.test.mjs through tsx (the cards are .tsx
// and import through `@/`): a run card's closed row in each of its shapes on
// a timeline, one event's row under each stamp, the stored preference's
// migration and a day's mark, rendered on the server and printed as JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToString } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs), should an import reach one.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { EventCard } = await import("../../components/shared/event-card.tsx");
const { EventCaptionContext } = await import("../../components/shared/mobile-spine.tsx");
const { GroupTxContext, WholeRunContext } = await import("../../components/shared/group-frame.tsx");
const { TimelineRunCard } = await import("../../components/shared/timeline-run-card.tsx");
const { SpineViewProvider } = await import("../../components/shared/mobile-spine.tsx");
const { FlowDayMark } = await import("../../components/shared/flow-day-mark.tsx");
const { TimelineDisplayContext, migrate } = await import("../../components/shared/timeline-display-context.tsx");

const h = React.createElement;
const base = { count: 3, firstTimestamp: 1_760_000_000, lastTimestamp: 1_760_200_000, eventRange: [97, 99] };
// Display's row stamp on the event number.
const numbered = { value: { rowStamp: "number" } };
const onSpine = (props) =>
  renderToString(
    h(TimelineDisplayContext.Provider, numbered, h(SpineViewProvider, null, h(TimelineRunCard, { ...base, ...props }))),
  );

const runs = {
  redemptions: onSpine({
    memberNoun: "redemption",
    spineIcon: "warning",
    tone: "caution",
    aggregates: [
      { verb: "Redeemed", value: 1.5, symbol: "WETH", provWhat: "Collateral redeemed" },
      { verb: "Cleared", value: 2500, symbol: "BOLD", provWhat: "Debt cleared" },
    ],
  }),
  custody: onSpine({
    memberNoun: "transfer",
    spineIcon: "custody",
    aggregates: [{ verb: "Sent", value: 10, symbol: "WETH", provWhat: "Collateral sent" }],
  }),
  custodyWithFee: onSpine({
    count: 6,
    memberNoun: "transfer",
    spineIcon: "custody",
    tone: "neutral",
    named: { n: 5, also: { n: 1, noun: "liquidation fee" }, other: 0 },
    aggregates: [
      { verb: "Sent", value: 10, symbol: "WETH", provWhat: "Collateral sent" },
      { verb: "Sent as liquidation fee", value: 1, symbol: "WETH", provWhat: "Collateral sent to the treasury" },
    ],
  }),
  namesTokens: onSpine({
    memberNoun: "deposit",
    tone: "neutral",
    namesTokens: true,
    aggregates: [{ verb: "Deposited", value: 25000, symbol: "USDC", provWhat: "Assets deposited" }],
  }),
  nothingSummed: onSpine({ memberNoun: "rate change", spineIcon: "rate-change" }),
  served: onSpine({
    memberNoun: "redemption",
    spineIcon: "warning",
    tone: "caution",
    aggregates: [{ verb: "Redeemed", value: 1.5, symbol: "WETH", provWhat: "Collateral redeemed" }],
    lead: h("span", null, "Served shape"),
  }),
  // One row that nothing opens, beside a pane.
  wholeNothingSummed: renderToString(
    h(
      WholeRunContext.Provider,
      { value: { words: "3 events" } },
      h(
        SpineViewProvider,
        null,
        h(TimelineRunCard, { ...base, tone: "neutral", memberNoun: "rate change", spineIcon: "rate-change" }),
      ),
    ),
  ),
  sameEnds: onSpine({ memberNoun: "rate change", spineIcon: "rate-change", eventRange: [5, 5] }),
};

const inStamp = (rowStamp, node) =>
  renderToString(
    h(SpineViewProvider, null, rowStamp ? h(TimelineDisplayContext.Provider, { value: { rowStamp } }, node) : node),
  );
const HASHES = ["0x" + "a".repeat(64), "0x" + "b".repeat(64)];
// One event's card as the timeline draws it, its moment and number from the
// caption's context.
const row = (rowStamp, txHash, extra = {}) =>
  inStamp(
    rowStamp,
    h(
      EventCaptionContext.Provider,
      { value: { kind: "Repaid", ts: 1_765_000_000, n: 7 } },
      h(EventCard, {
        avatar: null,
        slots: {
          event: { txHash, blockNumber: 1, timestamp: 1_765_000_000, number: 7 },
          spine: { icon: "none" },
          head: { label: "Repaid", deltas: [] },
          caption: "Repaid",
          cells: { none: "none" },
          ledgers: { none: "none" },
          explainer: { body: h("p", null, "A repayment.") },
          learnMore: { none: "none" },
          ...extra.slots,
        },
        ...extra.card,
      }),
    ),
  );
const folder = (rowStamp, txs, props) =>
  inStamp(
    rowStamp,
    h(GroupTxContext.Provider, { value: txs }, h(TimelineRunCard, { ...base, memberNoun: "redemption", ...props })),
  );
const stamps = {
  byDefault: row(undefined, HASHES[0]),
  noHash: row("tx", undefined),
  // A slot of its members' range.
  slotted: row("date", HASHES[0], { card: { numberSlot: h("span", null, "7–8") } }),
  servedTx: folder("tx", null, { folder: true, count: 1234 }),
  servedOne: folder("tx", null, { folder: true, count: 1 }),
  clientTx: folder("tx", HASHES),
};
// A card open on its one sentence, which it gives as the teaser with no body.
const oneSentence = row(undefined, HASHES[0], {
  slots: { explainer: { first: "The market was resumed.", body: null }, learnMore: null },
  card: { detailOpen: true },
});
const migrated = [
  {},
  { showTxHashes: true },
  { showTxHashes: true, showEventTimes: true },
  { rowStamp: "bogus" },
  { rowStamp: "number", showTxHashes: true },
  { showTxHash: false },
].map((stored) => migrate(stored));

process.stdout.write(
  JSON.stringify({
    stamps,
    oneSentence,
    migrated,
    runs,
    dayMark: renderToString(h(FlowDayMark, { ts: 1_765_000_000, flash: true })),
  }),
);
