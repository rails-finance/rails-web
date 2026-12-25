// Run by scripts/test/lido-lend-position-page.test.mjs through tsx (the notice
// and the overview are .tsx and import through `@/`): the page's fixtures under
// each head read, rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { LidoLendPositionNotice } = await import("../../components/protocol/lido-lend/lido-lend-position-notice.tsx");
const { LidoLendFirstView } = await import("../../components/protocol/lido-lend/lido-lend-first-view.tsx");
const { lidoLendCardSlots } = await import("../../components/protocol/lido-lend/lido-lend-position-card.tsx");
const { positionSegments } = await import("../../lib/shared/position-name.ts");
const { lidoLendPageParts } = await import("../../lib/lido-lend/rows.ts");
const { lidoLendLiveSummary } = await import("../../lib/lido-lend/live-view.ts");

const load = (name) => {
  const j = JSON.parse(
    readFileSync(new URL(`../fixtures/lido-lend-position-page/${name}.json`, import.meta.url), "utf8"),
  );
  return { head: j.head, ...lidoLendPageParts(j.positionId.split("-")[1], j.positions, j.timeline) };
};
const { lidoLendSheet } = await import("../../components/protocol/lido-lend/lido-lend-sheet.ts");
const { useLidoLendRow } = await import("../../components/protocol/lido-lend/use-lido-lend-row.ts");
const { PreviousEventContext } = await import("../../components/shared/chain-truth-event.tsx");
const { previousEventOf } = await import("../../lib/shared/event-order.ts");
const { WETH_WSTETH_MARKET } = await import("../../lib/lido-lend/deployment.ts");
/** Each event's sheet as its figures: a side's balance before, its rows and its balance after. */
const sheetsOf = (name) =>
  load(name).timeline.events.map((e) => {
    const { data: row, riders = [], held } = e.context;
    const coords = {
      marketId: WETH_WSTETH_MARKET.id,
      account: e.owner,
      blockNumber: e.blockNumber,
      txHash: e.txHash,
      timestamp: e.timestamp,
    };
    const sheet = lidoLendSheet(
      { row, steps: riders.map((r) => r.data), held, m: WETH_WSTETH_MARKET, coords, label: e.actionLabel },
      { status: "loading" },
    );
    const at = (a) => a?.value && String(a.value);
    return {
      name,
      src: row.src,
      side: row.side,
      sides: sheet?.sides.map((s) => ({
        id: s.id,
        word: s.name ?? s.side,
        before: at(s.before?.amount),
        rows: s.rows.map((r) => at(r.amount)),
        after: at(s.totalAmount),
      })),
    };
  });
/** The debt side's carry lines on a settlement whose served interest (0.2)
 *  differs from its debt before less the previous row's stored debt (0.3), with
 *  that row on the page and without it. The previous row's activation step
 *  holds the last debt of its transaction. */
const carriedLines = (held) => {
  const settled = load("sample").timeline.events.find((x) => x.context.data.src === "settle");
  const event = (id, blockNumber, data, riders = []) => ({
    ...settled,
    id,
    blockNumber,
    context: { ...settled.context, data: { ...settled.context.data, ...data }, riders },
  });
  const step = { ...settled.context.data, src: "collateral_activated", log_index: 7, block_number: "26548800" };
  const before = event("before", 26548800, { src: "borrow", log_index: 6, debt_after: "1000000000000000000" }, [
    { data: { ...step, debt_after: "109900000000000000000" } },
  ]);
  const now = event("now", settled.blockNumber, {
    debt_before: "110200000000000000000",
    debt_after: "105200000000000000000",
    interest_prev: "200000000000000000",
  });
  let lines;
  const Probe = () => {
    const { row, previous } = useLidoLendRow(now.id, now.context.data);
    const coords = { marketId: WETH_WSTETH_MARKET.id, previous };
    const sheet = lidoLendSheet(
      { row, steps: [], held: undefined, m: WETH_WSTETH_MARKET, coords, label: "Settled" },
      { status: "loading" },
    );
    lines = sheet.sides
      .find((s) => s.side === "debt")
      .carry.map((r) => ({ key: r.key, value: String(r.amount.value), inputs: r.amount.info.inputs }));
    return null;
  };
  const numberOf = (e) => (e === now ? 5 : held ? 4 : 3);
  const value = previousEventOf([before, now], numberOf);
  renderToString(React.createElement(PreviousEventContext.Provider, { value }, React.createElement(Probe)));
  return lines;
};
/** Each borrower row's collateral total where its price was read, is being read or was not. */
const noPrice = load("sample")
  .timeline.events.filter((e) => e.context.data.side === "borrow" && BigInt(e.context.data.coll_after ?? 0) > 0n)
  .map((e) =>
    ["loading", "miss"].map((status) => {
      const { data: row, riders = [], held } = e.context;
      const coords = {
        marketId: WETH_WSTETH_MARKET.id,
        account: e.owner,
        blockNumber: e.blockNumber,
        txHash: e.txHash,
      };
      const a = { row, steps: riders.map((r) => r.data), held, m: WETH_WSTETH_MARKET, coords, label: e.actionLabel };
      return lidoLendSheet(a, { status }).sides[0].total.none;
    }),
  );
const h = React.createElement;
const clean = (html) => html.replace(/<!-- -->/g, "");
const draw = (p, live) =>
  clean(renderToString(h(LidoLendPositionNotice, { p: live ? lidoLendLiveSummary(p, live) : p, live })));
const { head, position } = load("sample");
const vault = load("vault");
const closed = load("closed");
/** The sample with the head's position changed. */
const at = (patch, p = position) => draw(p, { ...head, position: { ...head.position, ...patch } });
const none = { raw: "0", n: 0 };
const slice = { raw: "7000000000000000000", n: 7 };
const quiet = { isNextToSettle: false, queueRootSlice: none, personalSlice: none, settlementLtv: null, strikes: 0 };
const splitOf = (patch) => ({ ...head.position.split, activating: none, dust: none, ...patch });
const matured = {
  ...position,
  borrow: { ...position.borrow, split: { ...position.borrow.split, state: "matured" } },
};
const overview = (over) =>
  clean(
    renderToString(
      h(LidoLendFirstView, {
        p: position,
        live: { ...head, position: { ...head.position, ...over } },
        rows: null,
        priceAssets: [],
        menu: null,
      }),
    ),
  );
// A component for the hooks the card's slots may call.
const segments = (p) => {
  let out;
  const Read = () => {
    out = positionSegments(lidoLendCardSlots({ p, surface: "detail" }).name, p.account);
    return null;
  };
  renderToString(h(Read));
  return out;
};
process.stdout.write(
  JSON.stringify({
    noPrice,
    sheets: ["sample", "vault", "closed"].flatMap(sheetsOf),
    carriedHeld: carriedLines(true),
    carriedNotHeld: carriedLines(false),
    sample: draw(position, head),
    reading: draw(position, null),
    failed: draw(position, undefined),
    closed: draw(closed.position, closed.head),
    vault: draw(vault.position, vault.head),
    quiet: at({ ...quiet, split: splitOf({}) }),
    past: at({ ...quiet, split: splitOf({}), healthy: false }),
    nextNothing: at({ ...quiet, split: splitOf({}), isNextToSettle: true }),
    own: at({ ...quiet, split: splitOf({}), settlementLtv: 0.7, ltv: 0.74, personalSlice: slice }),
    ownUnder: at({ ...quiet, split: splitOf({}), settlementLtv: 0.8, ltv: 0.74, personalSlice: slice }),
    banned: at({ ...quiet, split: splitOf({}), banned: true }),
    strikes: at({ ...quiet, split: splitOf({}), strikes: 1 }),
    dust: at({ ...quiet, split: splitOf({ dust: { raw: "400000000000000000", n: 0.4 } }) }),
    under: at({ ...quiet, split: splitOf({}), belowActivation: true }),
    matured: at(quiet, matured),
    lenderVault: at({ ...quiet, split: splitOf({}) }, { ...position, isVault: true }),
    heading: [position, vault.position, closed.position].map(segments),
    overviewSet: overview({ settlementLtv: 0.8 }),
    overviewUnset: overview({ settlementLtv: null }),
  }),
);
