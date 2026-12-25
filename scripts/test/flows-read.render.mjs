// Run by scripts/test/flows-read.test.mjs through tsx: an event card's cells
// under a flow-focus value in each state of its read, drawn to static markup.
// No page and no read: the replays run on the rows below. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs).
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;

const { FlowFocusContext, useFlowFocusRoot, useFlowFocusValue } = await import(
  "@/components/shared/flow-focus-context"
);
const { EventCellGrid } = await import("@/components/shared/event-cells");
const { liquityFlowTimeline, liquityFocusEvents } = await import("@/lib/shared/liquity-flows");
const { LiquityLedgerProvider } = await import("@/components/protocol/liquity-family/liquity-ledger");
const { FluidLedgerProvider } = await import("@/components/protocol/fluid/fluid-ledger");
const { FrankencoinLedgerProvider } = await import("@/components/protocol/frankencoin/frankencoin-ledger");
const { FxLedgerProvider } = await import("@/components/protocol/fx/fx-ledger");
const { LlamalendLedgerProvider } = await import("@/components/protocol/llamalend/llamalend-ledger");
const { MapleFlowsPoolContext, MapleLedgerProvider } = await import("@/components/protocol/maple/maple-ledger");
const { MakerLedgerProvider } = await import("@/components/protocol/makerdao/makerdao-ledger");
const { useMakerCells } = await import("@/components/protocol/makerdao/makerdao-cells");
const { useMakerFlows } = await import("@/hooks/useMakerFlows");
const { MorphoLedgerProvider } = await import("@/components/protocol/morpho/morpho-ledger");
const { useMorphoCells } = await import("@/components/protocol/morpho/morpho-cells");
const { useMorphoFlows } = await import("@/hooks/useMorphoFlows");
const { PolarisLedgerProvider } = await import("@/components/protocol/polaris/polaris-ledger");
const { PwnLedgerProvider } = await import("@/components/protocol/pwn/pwn-ledger");

const T0 = 1_760_000_000;
const NOW = T0 + 86_400 * 5;
const NONE = [];

/** The page's focus value as its hook builds it, around `children`. */
function Focus({ timeline = null, events = NONE, read, children }) {
  const value = useFlowFocusValue(useFlowFocusRoot(events), timeline, read);
  return h(FlowFocusContext.Provider, { value }, children);
}
const draw = (focus, el) => renderToStaticMarkup(h(Focus, focus, el));

// ── The family ledgers: the event states the closed figure ──
const COLL_CELL = [
  {
    kind: "ledger",
    side: "collateral",
    key: "collateral",
    label: "Collateral",
    changed: true,
    value: { after: { text: "12.5 COLL" } },
  },
];
const FAMILIES = {
  liquity: [LiquityLedgerProvider, {}],
  fluid: [FluidLedgerProvider, {}],
  frankencoin: [FrankencoinLedgerProvider, {}],
  fx: [FxLedgerProvider, {}],
  llamalend: [LlamalendLedgerProvider, {}],
  makerdao: [MakerLedgerProvider, {}],
  maple: [MapleLedgerProvider, { pool: "pool" }],
  morpho: [MorphoLedgerProvider, {}],
  polaris: [PolarisLedgerProvider, { flowRow: true }],
  pwn: [PwnLedgerProvider, { flowRow: true }],
};
const family = (name, focus, eventId = "e") => {
  const [Provider, props] = FAMILIES[name];
  return draw(
    focus,
    h(
      MapleFlowsPoolContext.Provider,
      { value: "pool" },
      h(Provider, { ...props, eventId, eventTs: T0 }, h(EventCellGrid, { cells: COLL_CELL })),
    ),
  );
};
const families = Object.fromEntries(
  Object.keys(FAMILIES).map((f) => [
    f,
    Object.fromEntries(["reading", "failed", "withheld", "done"].map((read) => [read, family(f, { read })])),
  ]),
);
const opened = {
  id: "open",
  ts: T0,
  block: 100,
  tx: "0xopen",
  kind: "owner",
  collAfter: 10,
  debtAfter: 5000,
  collOp: 10,
  debtOp: 5000,
  upfrontFee: 0,
  collFromRedist: 0,
  debtFromRedist: 0,
  surplus: 0,
  price: 2000,
};
const liquityAnswered = family(
  "liquity",
  {
    read: "done",
    events: liquityFocusEvents([opened], "WETH", "BOLD"),
    timeline: liquityFlowTimeline([opened], {
      collSymbol: "WETH",
      debtSymbol: "BOLD",
      surplusClaimed: false,
      now: NOW,
      live: null,
    }),
  },
  "open",
);

// ── MakerDAO's and Morpho's cells: how many hold a ledger's place, and the
// read each family's hook hands its focus value on a page's first render ──
const held = (useCells, read) => {
  let n;
  draw(
    { read },
    h(function Cells() {
      n = useCells().filter((c) => c.kind === "ledger").length;
      return null;
    }),
  );
  return n;
};
const makerCells = () =>
  useMakerCells(
    {
      eventType: "frob",
      ilk: "ETH-A",
      collateralSymbol: "ETH",
      debtSymbol: "DAI",
      inkAfter: "10",
      dink: "10",
      debtAfter: "5000",
    },
    { blockNumber: 100 },
    "e",
  );
const morphoCells = () =>
  useMorphoCells(
    {
      eventType: "supply_collateral",
      side: "collateral",
      collateralSymbol: "wstETH",
      loanSymbol: "USDC",
      collateralAfter: "2",
      assetsDelta: "2",
      debtAfter: "0",
    },
    { blockNumber: 100 },
    undefined,
  );
const byRead = (useCells) =>
  Object.fromEntries(["reading", "failed", "withheld", "done"].map((read) => [read, held(useCells, read)]));
const hookRead = (useFlows) => {
  let out;
  renderToStaticMarkup(
    h(function Page() {
      const flows = useFlows({ wholeEvents: null });
      out = [flows.read, flows.focus.read];
      return null;
    }),
  );
  return out;
};

// ── The cToken account cells and their sheet ──
const { CTokenLedgerContext, useCTokenLedgerCells } = await import("@/components/shared/ctoken-event-ledger");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
const { ctokenEventStates, ctokenFlowReplay, ctokenFlowTimeline, ctokenFocusEvents } = await import(
  "@/lib/shared/ctoken-flows"
);
const sheetWord = (sheet) => (sheet === null ? "waiting" : sheet === undefined ? "cells" : "sheet");
const drawCard = (focus, Card, wrap = (x) => x) => {
  let sheet;
  const html = draw(focus, wrap(h(Card, { onSheet: (s) => (sheet = sheetWord(s)) })));
  return { html, sheet };
};
const mint = {
  id: "mint",
  ts: T0,
  block: 100,
  tx: "0xmint",
  kind: "supply",
  market: "dai",
  symbol: "DAI",
  underlying: null,
  supplyBefore: 0,
  supplyAfter: 1000,
  debtBefore: null,
  debtAfter: null,
  exchangeRate: 0.02,
  amount: 1000,
  price: 1,
};
const cOpts = { vocab: { brand: "Compound", receipt: "cToken" }, now: NOW, live: null };
const cReplay = ctokenFlowReplay([mint], cOpts);
const cAnswered = {
  read: "done",
  timeline: ctokenFlowTimeline([mint], cOpts),
  events: ctokenFocusEvents(cReplay),
};
const cStates = ctokenEventStates(cReplay);
const ctoken = (focus, states, eventId = "mint") =>
  drawCard(
    focus,
    function Card({ onSheet }) {
      onSheet(
        useCompoundV2Sheet({
          ctx: { eventType: "mint", market: "dai", marketSymbol: "DAI", side: "supply" },
          eventId,
          label: "Supply",
        }),
      );
      const { cells, ledgers } = useCTokenLedgerCells(eventId, T0);
      return ledgers.provider(h(EventCellGrid, { cells }));
    },
    (el) => h(CTokenLedgerContext.Provider, { value: { states, brand: "Compound" } }, el),
  );

/** What the last row's sheet says of Risk and Limits. */
const riskFigures = (rows) => {
  const replay = ctokenFlowReplay(rows, cOpts);
  const { id, kind, side } = { side: rows.length > 1 ? "debt" : "supply", ...rows.at(-1) };
  let out;
  const Card = () => {
    const sheet = useCompoundV2Sheet({
      ctx: { eventType: kind === "supply" ? "mint" : kind, market: "dai", marketSymbol: "DAI", side },
      eventId: id,
      label: "Event",
    });
    out = Object.fromEntries(
      sheet.panels.flatMap((p) => [...p.rows, ...(p.breakdown ?? [])]).map((r) => [r.key, r.value.none]),
    );
    return null;
  };
  draw(
    { read: "done", timeline: ctokenFlowTimeline(rows, cOpts), events: ctokenFocusEvents(replay) },
    h(CTokenLedgerContext.Provider, { value: { states: ctokenEventStates(replay), brand: "Compound" } }, h(Card)),
  );
  return out;
};
const owed = {
  ...mint,
  id: "borrow",
  ts: T0 + 60,
  block: 101,
  tx: "0xborrow",
  kind: "borrow",
  supplyBefore: null,
  supplyAfter: null,
  debtBefore: 0,
  debtAfter: 100,
  exchangeRate: null,
  amount: 100,
};

// ── Compound V3: a borrow, which states the base and no collateral, and a
// collateral supply, which states the asset it moved, and a base supply ──
const { CompoundFlowReplayContext } = await import("@/components/protocol/compound/compound-ledger");
const { useCompoundCells } = await import("@/components/protocol/compound/compound-event-detail");
const { compoundFlowReplay, compoundFlowTimeline, compoundFocusEvents } = await import("@/lib/compound/flows");
const cometRow = (x) => ({
  tx: x.id,
  baseAfter: 0,
  baseInterest: 0,
  units: { delta: BigInt(0), after: BigInt(0), interest: BigInt(0) },
  baseUnsettled: false,
  usdValue: null,
  factors: null,
  prices: { "0xcoll": 4000, "0xbase": 1 },
  ...x,
});
const cometRows = [
  cometRow({
    id: "supply",
    ts: T0 - 86_400,
    block: 90,
    kind: "supply_collateral",
    isBase: false,
    token: "0xcoll",
    symbol: "wstETH",
    delta: 2,
    collAfter: 2,
  }),
  cometRow({
    id: "borrow",
    ts: T0,
    block: 100,
    kind: "withdraw",
    isBase: true,
    token: "0xbase",
    symbol: "USDC",
    delta: -1000,
    baseAfter: -1000,
    units: { delta: BigInt(-1_000_000_000), after: BigInt(-1_000_000_000), interest: BigInt(0) },
  }),
];
const cometOpts = {
  baseToken: "0xbase",
  baseSymbol: "USDC",
  baseDecimals: 6,
  now: NOW,
  live: null,
  comet: "cUSDCv3",
  quoteUnit: "USD",
};
const cometReplay = compoundFlowReplay(cometRows, cometOpts);
const cometAnswered = {
  read: "done",
  timeline: compoundFlowTimeline(cometRows, cometOpts),
  events: compoundFocusEvents(cometReplay),
};
const BORROW = {
  eventType: "withdraw",
  market: "usdc",
  marketLabel: "cUSDCv3",
  assetSymbol: "USDC",
  isBase: true,
  assetsDelta: "-1000",
  baseAfter: "-1000",
};
const SUPPLY = {
  eventType: "supply_collateral",
  market: "usdc",
  marketLabel: "cUSDCv3",
  assetSymbol: "wstETH",
  isBase: false,
  assetsDelta: "2",
  baseAfter: "0",
  collateralAfter: "2",
};
/** The same supply on an account that lends base, and a supply of that base. */
const SUPPLY_LENDER = { ...SUPPLY, baseAfter: "50" };
const LEND = { ...BORROW, eventType: "supply", assetsDelta: "50", baseAfter: "50" };
const compound = (focus, replay, ctx = BORROW, eventId = "borrow") =>
  drawCard(
    focus,
    function Card({ onSheet }) {
      const { cells, ledgers, sheet } = useCompoundCells({
        ctx,
        blockNumber: 100,
        timestamp: T0,
        eventId,
        label: "Event",
      });
      onSheet(sheet);
      return ledgers.provider(h(EventCellGrid, { cells }));
    },
    (el) => h(CompoundFlowReplayContext.Provider, { value: replay }, el),
  );

process.stdout.write(
  JSON.stringify({
    families,
    liquityAnswered,
    cells: { makerdao: byRead(makerCells), morpho: byRead(morphoCells) },
    hooks: { makerdao: hookRead(useMakerFlows), morpho: hookRead(useMorphoFlows) },
    ctoken: {
      reading: ctoken({ read: "reading" }, null),
      answered: ctoken(cAnswered, cStates),
      failed: ctoken({ read: "failed" }, null),
      withheld: ctoken({ read: "withheld" }, null),
      missing: ctoken(cAnswered, cStates, "other"),
      figures: [riskFigures([mint]), riskFigures([mint, owed])],
    },
    compound: {
      reading: compound({ read: "reading" }, null),
      answered: compound(cometAnswered, cometReplay),
      failed: compound({ read: "failed" }, null),
      supplyAnswered: compound(cometAnswered, cometReplay, SUPPLY, "supply"),
      supplyFailed: compound({ read: "failed" }, null, SUPPLY, "supply"),
      lenderFailed: compound({ read: "failed" }, null, SUPPLY_LENDER, "supply"),
      lendFailed: compound({ read: "failed" }, null, LEND, "lend"),
    },
  }),
);
