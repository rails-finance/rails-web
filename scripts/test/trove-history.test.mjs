// A Trove's history in its first view's summary: the facts
// (lib/liquity-v2/trove-history.ts), the shared order that settles them into
// sentences with the empty ones left out (components/shared/first-view/history.ts
// over FIRST_VIEW_HISTORY_ORDER), and the paragraph TroveFirstView draws over the
// four trove-page fixtures. The view is bundled with tsx's esbuild into a
// temporary module under node_modules/.cache, as liquity-v1-closed-life-pane.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { yamlContent } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { historySentences } from "../../components/shared/first-view/history.ts";
import { FIRST_VIEW_HISTORY_ORDER } from "../../lib/shared/ui-grammar.ts";

registerAppResolver();
const { calculateEconomicsFromEvents, isLiquityMinimal } = await import("../../lib/liquity/economics.ts");
const { liquityV2FlowEvents } = await import("../../lib/shared/liquity-flows.ts");
const { troveHistory } = await import("../../lib/liquity-v2/trove-history.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const fixture = (name) => {
  const d = JSON.parse(readFileSync(join(ROOT, `scripts/fixtures/liquity-v2-trove-page/${name}.json`), "utf8"));
  return { ...d, trove: Array.isArray(d.troves.data) ? d.troves.data[0] : d.troves.data };
};

/** The history as TroveFirstView builds it, from a fixture's answer. */
const historyOf = ({ trove, timeline }, debtNow = trove.status === "open" ? trove.debt.current : 0) =>
  troveHistory({
    events: timeline.events.filter(isLiquityMinimal),
    econ: calculateEconomicsFromEvents(timeline.events),
    peak: { coll: trove.collateral.peakAmount, debt: trove.debt.peak },
    redemptionCount: trove.activity.redemptionCount,
    debtNow,
  });

/** The facts as the summary hands them to the shared order. */
const factsOf = (h) => [
  { kind: "opened", present: true },
  { kind: "peak", present: h.peak.present },
  { kind: "redeemed", present: h.redeemed.present },
  { kind: "interest", present: h.interest.present },
  { kind: "rate-changes", present: h.rateChanges.present },
  { kind: "delegate-joins", present: h.delegateJoins.present },
];
const kinds = (facts) => historySentences(facts, FIRST_VIEW_HISTORY_ORDER).map((s) => s.map((f) => f.kind));

test("sample: five rate changes and no redemptions, so no redemption sentence", () => {
  const h = historyOf(fixture("sample"));
  assert.equal(h.opened.coll, 1);
  assert.equal(h.opened.debt, 2001.38);
  assert.equal(h.rateChanges.count, 5);
  assert.equal(h.redeemed.present, false);
  assert.equal(h.delegateJoins.present, false);
  assert.deepEqual(kinds(factsOf(h)), [["opened"], ["peak"], ["interest", "rate-changes"]]);
});

test("liquidated: the same history, its interest the closed figure's", () => {
  const f = fixture("liquidated");
  const h = historyOf(f);
  const econ = calculateEconomicsFromEvents(f.timeline.events);
  assert.equal(h.interest.amount, econ.costs.totalInterestPaid + econ.costs.totalUpfrontFees);
  assert.deepEqual(kinds(factsOf(h)), [["opened"], ["peak"], ["interest", "rate-changes"]]);
});

/** A flow fixture's events with the API's cents-rounded floats, its integers kept. */
const rounded = (name) => {
  const { events } = JSON.parse(
    readFileSync(join(ROOT, `scripts/verify/fixtures/liquity-flows-v2-${name}.json`), "utf8"),
  );
  const fill = (o) => {
    if (!o?.raw) return;
    for (const [k, raw] of Object.entries(o.raw)) if (/debt/i.test(k)) o[k] = Math.round(Number(raw) / 1e16) / 100;
    for (const [k, raw] of Object.entries(o.raw)) if (/coll/i.test(k)) o[k] = Math.round(Number(raw) / 1e14) / 1e4;
  };
  for (const { context } of events)
    for (const k of ["troveOperation", "stateBefore", "stateAfter"]) fill(context.data[k]);
  return events;
};

test("many redemptions: the overview and the lifetime figures state one sum, the logs'", () => {
  for (const name of ["liquidated", "redeemed"]) {
    const events = rounded(name);
    const rows = events.map((e) => e.context.data).filter((c) => c.operation === "redeemCollateral");
    assert.ok(rows.length > 40, `${name}: ${rows.length} redemptions`);
    const logs = rows.reduce((t, c) => t - BigInt(c.troveOperation.raw.debtChangeFromOperation), BigInt(0));
    const floats = rows.reduce((t, c) => t - c.troveOperation.debtChangeFromOperation, 0);
    assert.notEqual(floats.toFixed(4), (Number(logs) / 1e18).toFixed(4), "the rounded rows add up to another figure");
    const econ = calculateEconomicsFromEvents(events);
    const h = troveHistory({
      events,
      econ,
      peak: { coll: 0, debt: 0 },
      redemptionCount: rows.length,
      debtNow: 0,
    });
    const lifetime = econ.redemption.totalDebtCleared;
    assert.equal(h.redeemed.debtCleared, Number(econ.digits.redeemed.digits));
    assert.equal(lifetime, h.redeemed.debtCleared);
    assert.equal(BigInt(econ.digits.redeemed.digits.replace(/\.(\d*)$/, (_, f) => f.padEnd(18, "0"))), logs);
    const flows = liquityV2FlowEvents(events)
      .filter((e) => e.kind === "redemption")
      .reduce((t, e) => t - e.debtOp, 0);
    assert.ok(Math.abs(flows - lifetime) < 1e-8, `${name}: the chart's ${flows} against ${lifetime}`);
  }
});

test("the order is the constant's, whatever order the facts come in", () => {
  const facts = [
    { kind: "delegate-joins", present: true },
    { kind: "redeemed", present: true },
    { kind: "rate-changes", present: true },
    { kind: "opened", present: true },
    { kind: "interest", present: true },
    { kind: "peak", present: true },
  ];
  assert.deepEqual(kinds(facts), [["opened"], ["peak"], ["redeemed"], ["interest", "rate-changes", "delegate-joins"]]);
});

test("a fact with nothing to say is left out, and a sentence with no fact goes", () => {
  const facts = [
    { kind: "opened", present: true },
    { kind: "peak", present: false },
    { kind: "redeemed", present: false },
    { kind: "interest", present: false },
    { kind: "rate-changes", present: true },
  ];
  assert.deepEqual(kinds(facts), [["opened"], ["rate-changes"]]);
});

// A small Trove of its own: open, a delegate join, a redemption.
const ev = (timestamp, operation, debt, coll) => ({
  timestamp,
  context: { protocol: "liquity-v2-troves", data: { operation, stateAfter: { debt, coll } } },
});
const ECON = {
  position: { totalBorrowed: 1000, totalRepaid: 0 },
  costs: { totalUpfrontFees: 2 },
  redemption: { totalDebtCleared: 300 },
  liquidation: null,
};

test("counts, a redemption, and peaks that are the opening's", () => {
  const h = troveHistory({
    events: [
      ev(1, "openTrove", 1002, 1),
      ev(2, "setInterestBatchManager", 1002, 1),
      ev(3, "redeemCollateral", 720, 0.9),
    ],
    econ: ECON,
    peak: { coll: 1, debt: 1002 },
    redemptionCount: 1,
    debtNow: 720,
  });
  assert.equal(h.peak.present, false);
  assert.deepEqual([h.redeemed.count, h.redeemed.debtCleared, h.redeemed.present], [1, 300, true]);
  assert.equal(h.rateChanges.present, false);
  assert.deepEqual([h.delegateJoins.count, h.delegateJoins.present], [1, true]);
  // 720 owed + 300 redeemed − 1,000 borrowed − 2 upfront = 18 of interest, + 2 upfront.
  assert.equal(h.interest.amount, 20);
  assert.deepEqual(kinds(factsOf(h)), [["opened"], ["redeemed"], ["interest", "delegate-joins"]]);
});

test("an opening inside a batch counts as a delegate join", () => {
  const h = troveHistory({
    events: [ev(1, "openTroveAndJoinBatch", 1002, 1)],
    econ: { ...ECON, redemption: null },
    peak: { coll: 1, debt: 1002 },
    redemptionCount: 0,
    debtNow: 1002,
  });
  assert.equal(h.delegateJoins.count, 1);
  assert.equal(h.redeemed.present, false);
});

test("no history without the lifetime figures or the opening event", () => {
  const input = { econ: ECON, peak: { coll: 1, debt: 1 }, redemptionCount: 0, debtNow: 0 };
  assert.equal(troveHistory({ ...input, events: [ev(2, "adjustTrove", 1, 1)] }), null);
  assert.equal(troveHistory({ ...input, econ: null, events: [ev(1, "openTrove", 1, 1)] }), null);
});

// ── The paragraph TroveFirstView draws ──

const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/trove-history-"));
const out = join(dir, "view.mjs");
let React, renderToStaticMarkup, TroveFirstView;
try {
  await esbuild.build({
    entryPoints: [join(ROOT, "components/trove/TroveFirstView.tsx")],
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      yamlContent,
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  React = await import("react");
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ TroveFirstView } = await import(pathToFileURL(out).href));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

/** The summary's markup for a fixture: its text, and its count of receipts. */
const summaryOf = (name, whole = true, extra = {}) => {
  const f = fixture(name);
  const html = renderToStaticMarkup(
    React.createElement(TroveFirstView, {
      trove: f.trove,
      prices: f.prices.data,
      priceAssets: [],
      menu: null,
      flowTimeline: null,
      readBlock: null,
      events: f.timeline.events,
      whole,
      map: React.createElement("i"),
      mapHref: null,
      ...extra,
    }),
  );
  const p = html.match(/data-first-view-summary="">(.*?)<\/p>/)[1];
  return { text: p.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"), html: p, page: html };
};

const OPENED =
  "This Trove on Liquity V2 (WETH branch) opened on 23 Aug 2025 with 1.00 WETH of collateral and 2.0K BOLD of debt.";
const PEAK = "Its collateral peaked at 193.63 WETH and its debt at 190.1K BOLD.";

test("an open Trove's history ends on today's values; a peak that prints as today's is left out", () => {
  assert.equal(
    summaryOf("sample").text,
    `${OPENED} ${PEAK} It has been charged 7.6K BOLD of interest and fees and changed its interest rate 5 times. ` +
      "Today it holds 133.13 WETH of collateral and 97.0K BOLD of debt; its LTV is 49.6% and its interest rate is 5.2%.",
  );
  assert.equal(
    summaryOf("sample2").text,
    "This Trove on Liquity V2 (WETH branch) opened on 19 Nov 2026 with 20.38 WETH of collateral and 26.8K BOLD of debt. " +
      "It has been charged 164.41 BOLD of interest and fees and changed its interest rate 4 times. " +
      "Today it holds 25.76 WETH of collateral and 26.9K BOLD of debt; its LTV is 70.7% and its interest rate is 0.5%.",
  );
});

test("a closed Trove's history ends on how and when it ended", () => {
  assert.equal(
    summaryOf("closed").text,
    `${OPENED} ${PEAK} It paid 7.6K BOLD of interest and fees and changed its interest rate 5 times. It closed on 16 Dec 2026, after 16 months.`,
  );
  // The figure of the same total takes the sentence's words.
  assert.match(summaryOf("closed").page, /Interest and fees paid/);
  assert.doesNotMatch(summaryOf("closed").page, /Interest paid/);
  assert.equal(
    summaryOf("liquidated").text,
    `${OPENED} ${PEAK} It paid 7.6K BOLD of interest and fees and changed its interest rate 5 times. ` +
      "It was liquidated on 16 Dec 2026, after 16 months, which cleared 97.0K BOLD of debt and seized 128.91 WETH of collateral, " +
      "leaving 4.22 WETH for the owner to claim.",
  );
});

test("the glance draws both bars at a price, and without one says whether the read failed", () => {
  const priced = summaryOf("sample").page;
  assert.match(priced, /bg-blue-500" data-glance-track/);
  assert.doesNotMatch(priced, /data-first-view-eyeball-unavailable/);
  for (const [prices, says] of [
    [undefined, "not read"],
    [{}, "price unavailable"],
  ]) {
    const { page } = summaryOf("sample", true, { prices });
    assert.doesNotMatch(page, /bg-blue-500" data-glance-track/);
    assert.match(page, new RegExp(`data-first-view-eyeball-unavailable="">${says}<`));
    // The collateral's dollars, the LTV and the drop to liquidation say the same.
    assert.match(page, new RegExp(`<span class="text-rb-500">${says}</span>`));
    assert.equal(page.split(`tabular-nums text-foreground">${says}<`).length - 1, 2);
  }
  // A branch with no known MCR: the LTV still gives the reason.
  const trove = { ...fixture("sample").trove, collateralType: "UNKNOWN" };
  const { page } = summaryOf("sample", true, { trove, prices: undefined });
  assert.equal(page.split('tabular-nums text-foreground">not read<').length - 1, 1);
});

test("every figure in the paragraph is a receipt", () => {
  // liquidated adds how long it was open; redeemed the redemption's count and
  // debt and the join's count.
  for (const [name, receipts] of [
    ["sample", 11],
    ["liquidated", 12],
    ["redeemed", 14],
  ]) {
    const { html } = summaryOf(name);
    // Each <Prov> draws one span; the words between them hold no digit but
    // the protocol's name.
    const bare = html
      .replace(/<span[^>]*>.*?<\/span>/g, "")
      .replace(/<[^>]+>/g, "")
      .replace(/&#x27;/g, "'");
    assert.equal((html.match(/data-prov-covered/g) ?? []).length, receipts, name);
    assert.doesNotMatch(bare.replace("Liquity V2", ""), /\d/, bare);
  }
});

test("without the whole history, the summary is today's", () => {
  assert.equal(
    summaryOf("sample", false).text,
    "This Trove on Liquity V2 (WETH branch) holds 133.13 WETH of collateral and 97.0K BOLD of debt. Its LTV is 49.6% and its interest rate is 5.2%.",
  );
});

test("a redemption and a delegate join render on the redeemed fixture", () => {
  assert.equal(
    summaryOf("redeemed").text,
    `${OPENED} ${PEAK} It was redeemed once, clearing 20.0K BOLD of its debt. ` +
      "It has been charged 7.6K BOLD of interest and fees, changed its interest rate 5 times and joined a delegate's batch once. " +
      "Today it holds 119.60 WETH of collateral and 77.0K BOLD of debt; its LTV is 43.8% and its interest rate is 4.5%.",
  );
});

/** "Against holding" for one token: `net` WETH at $1,567.60. */
const holding = (net, unit) => ({
  tokens: [
    {
      symbol: "WETH",
      into: net < 0 ? -net : 0,
      outOf: net > 0 ? net : 0,
      held: 0,
      owed: 0,
      net,
      price: { usd: 1567.6, note: "the oracle" },
    },
  ],
  pricedAt: "page",
  block: null,
  blocksPerRow: false,
  ...(unit ? { unit } : {}),
});

test("against holding is the history's last sentence, and its note goes", () => {
  const open = summaryOf("sample", true, { againstHolding: holding(-5) });
  assert.match(open.text, /its interest rate is 5\.2%\. At today's prices, it is \$7,838 behind holding its tokens\.$/);
  assert.equal((open.html.match(/data-prov-covered/g) ?? []).length, 12);
  assert.doesNotMatch(open.page, /data-first-view-note/);
  const closed = summaryOf("closed", true, { againstHolding: holding(5) });
  assert.match(
    closed.text,
    /It closed on 16 Dec 2026, after 16 months\. At today's prices, it came out \$7,838 ahead of holding its tokens\.$/,
  );
});

test("against holding stays the note without a history, or in a token unit", () => {
  const partial = summaryOf("sample", false, { againstHolding: holding(-5) });
  assert.doesNotMatch(partial.text, /At today's prices/);
  assert.match(partial.page, /data-first-view-note/);
  const inWeth = summaryOf("sample", true, {
    againstHolding: holding(-5, { symbol: "WETH", at: "at today's oracle price" }),
  });
  assert.doesNotMatch(inWeth.text, /At today's prices/);
  assert.match(inWeth.page, /data-first-view-note/);
});
