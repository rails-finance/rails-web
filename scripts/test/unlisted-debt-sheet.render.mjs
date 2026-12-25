// Prints the Compound V2, Aave V3 and Morpho sheets of an event that
// leaves no debt the events show, on an account whose live read finds one and
// on one whose does not (unlisted-debt-sheet.test.mjs).
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { EventSheetView } = await import("@/components/shared/event-sheet");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { UnlistedDebtContext } = await import("@/components/shared/unlisted-debt-context");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { compoundV2FlowRows, compoundV2RowPrices } = await import("@/lib/compound-v2/flows");
const C = await import("@/lib/shared/ctoken-flows");

const f = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v2-flows.json", "utf8")).fixtures.find(
  (x) => x.name === "closed-repaid-transfers",
);
const rows = compoundV2FlowRows(f.events, new Map([...compoundV2RowPrices(f.events), ...Object.entries(f.prices)]));
const opts = { vocab: { brand: "Compound", receipt: "cToken" }, now: f.events.at(-1).timestamp + 60, live: null };
const rp = C.ctokenFlowReplay(rows, opts);
const value = {
  model: buildFlowModel(C.ctokenFlowTimeline(rows, opts)),
  events: C.ctokenFocusEvents(rp),
  read: "done",
};
const states = C.ctokenEventStates(rp);
const owes = (e) => states.get(e.id)?.balances.debt.some((b) => b.amount > 1e-6);
const at = {
  repaid: f.events.filter((e) => e.context.data.eventType === "repay" && !owes(e)).at(-1),
  owing: f.events.find(owes),
};

function Sheet({ e }) {
  const sheet = useCompoundV2Sheet({ ctx: e.context.data, eventId: e.id, label: e.actionLabel ?? "Repay" });
  return sheet ? h(EventSheetView, { sheet, breakdown: false }) : null;
}
const draw = (e, unlisted) =>
  renderToStaticMarkup(
    h(
      UnlistedDebtContext.Provider,
      { value: unlisted },
      h(
        FlowFocusContext.Provider,
        { value },
        h(CTokenLedgerContext.Provider, { value: { states, brand: "Compound" } }, h(Sheet, { e })),
      ),
    ),
  );

// The Aave family's sheet around a repayment, from the position read's two
// sources of balances: the events, and the chain at the block.
const { aaveFamilySheet } = await import("@/components/protocol/aave-v3/aave-family-sheet");
const none = (sheet) => ({
  debt: sheet.sides.find((s) => s.side === "debt").total,
  tip: sheet.sides.find((s) => s.side === "debt").totalTip,
  amount: sheet.sides.find((s) => s.side === "debt").totalAmount?.text ?? null,
  ...Object.fromEntries(
    sheet.panels.flatMap((p) =>
      p.rows.map((r) => [
        r.key,
        { text: r.value.text, none: r.value.none, why: r.value.why, change: r.change ?? null },
      ]),
    ),
  ),
});
const lane = (before, after) => ({ before, after, scaledBefore: before, scaledAfter: after, index: "1", rate: "0" });
const side = (debt) => ({
  totalCollateralBase: "300000000000",
  totalDebtBase: `${debt}00000000`,
  ltvBps: 8000,
  liquidationThresholdBps: 8300,
  healthFactor: debt === 0 ? null : "2490000000000000000",
});
const aave = ({ owed = 0, balances = "scaled-deltas", unlisted }) =>
  none(
    aaveFamilySheet({
      state: {
        wallet: "0x1",
        market: "0x2",
        marketKey: "core",
        block: 100,
        txHash: "0xaa",
        txIndex: 0,
        blockTimestamp: 1_769_000_000,
        complete: true,
        reserves: [
          [
            "WETH",
            "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
            18,
            3000,
            lane("1000000000000000000", "1000000000000000000"),
            lane("0", "0"),
          ],
          [
            "USDC",
            "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
            6,
            1,
            lane("0", "0"),
            lane("2000000000", `${owed}000000`),
          ],
        ].map(([symbol, reserve, decimals, price, supply, debt]) => ({
          symbol,
          reserve,
          decimals,
          supply,
          debt,
          collateral: { before: true, after: true },
          priceBase: String(price * 1e8),
          ltvBps: 8000,
          liquidationThresholdBps: 8300,
          inEmode: false,
        })),
        emode: null,
        account: { before: side(2000), after: side(owed) },
        sources: {
          balances,
          settings: "pool-events",
          market: "chain-read-at-block",
          marketReadBlock: 100,
          poolRevision: 9,
        },
        notes: [],
      },
      prev: undefined,
      coords: { txHash: "0xaa", blockNumber: 100 },
      label: "Repay",
      eventType: "repay",
      unlisted,
    }),
  );

// Morpho: a row that leaves no debt and one that leaves some.
const { morphoSheet } = await import("@/components/protocol/morpho/morpho-sheet");
const { morphoHealthMove } = await import("@/lib/morpho/use-market-at-block");
const loans = JSON.parse(readFileSync("scripts/verify/fixtures/morpho-flows.json", "utf8")).fixtures.flatMap(
  (x) => x.events,
);
const morpho = (e, unlisted, status = "ok") => {
  const ctx = e.context.data;
  const end = { price: 2, borrowApr: 0.02 };
  const read =
    status === "ok"
      ? { status, marketId: ctx.marketId, lltv: 0.86, lif: 1.05, prev: { ...end, block: 1 }, at: { ...end, block: 2 } }
      : { status };
  return none(
    morphoSheet({
      ctx,
      coords: { txHash: e.txHash, blockNumber: e.blockNumber, chainId: 1 },
      flows: e.flows,
      label: "Repay",
      read,
      move: status === "ok" ? morphoHealthMove(ctx, read, e.blockNumber) : null,
      unlisted,
    }),
  );
};
const repay = (left) =>
  loans.find(
    (e) =>
      e.context.data.eventType === "repay" &&
      e.context.data.debtAfter != null &&
      Number(e.context.data.debtAfter) > 1e-6 === left,
  );

console.log(
  JSON.stringify({
    ...Object.fromEntries(
      Object.entries(at).flatMap(([k, e]) => [
        [k, draw(e, false)],
        [`${k}Unlisted`, draw(e, true)],
      ]),
    ),
    aave: {
      repaid: aave({ unlisted: false }),
      unlisted: aave({ unlisted: true }),
      chain: aave({ unlisted: true, balances: "chain-read-at-block" }),
      chainListed: aave({ unlisted: false, balances: "chain-read-at-block" }),
      owing: aave({ owed: 1000, unlisted: false }),
      owingUnlisted: aave({ owed: 1000, unlisted: true }),
    },
    morpho: {
      repaid: morpho(repay(false), false),
      unlisted: morpho(repay(false), true),
      loading: morpho(repay(false), true, "loading"),
      owing: morpho(repay(true), false),
      owingUnlisted: morpho(repay(true), true),
    },
  }),
);
