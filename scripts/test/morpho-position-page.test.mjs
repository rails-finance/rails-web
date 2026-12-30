/* The Ethereum Morpho position page: what its strip marks under a filter, a
 * closed position's lives (lib/morpho/flows.ts), and its fixtures
 * (lib/morpho/position-page-fixture.ts). */
import { createHash } from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { morphoLastLife, morphoFlowEvents, morphoFlowMarks, morphoFlowReplay, morphoFlowTimeline } = await import(
  ROOT + "lib/morpho/flows.ts"
);
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { morphoPageFixturePath, readMorphoPageFixture } = await import(ROOT + "lib/morpho/position-page-fixture.ts");
const { morphoLastLifeView, morphoLiveEmpty, morphoOverviewOf } = await import(ROOT + "lib/morpho/overview-state.ts");
const { morphoPositionToMarkdown } = await import(ROOT + "lib/morpho/position-to-markdown.ts");
const { startLiveRead } = await import(ROOT + "lib/shared/live-read.ts");
const { morphoApy } = await import(ROOT + "lib/morpho/terms.ts");

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/morpho-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const sample = load("sample");
const rows = morphoFlowEvents(sample.timeline.events, 1, new Map(sample.prices));
const opts = {
  loanSymbol: "USDC",
  collSymbol: "wstETH",
  lltv: sample.position.lltv,
  now: sample.chain.timestamp,
  live: null,
};
const replay = morphoFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};

test("over every event the marks are the whole history's", () => {
  const all = morphoFlowMarks(replay, opts, new Set(rows.map((r) => r.id)));
  assert.deepEqual(ticks(all), ticks(morphoFlowTimeline(rows, opts)));
});

test("over some events the marks are those events' days and sides, as in the whole history", () => {
  const whole = ticks(morphoFlowTimeline(rows, opts));
  const repays = rows.filter((r) => r.kind === "repay" && !rows.some((o) => o !== r && o.tx === r.tx));
  assert.equal(repays.length, 1);
  const day = Math.floor(repays[0].ts / DAY);
  const marks = ticks(morphoFlowMarks(replay, opts, new Set(repays.map((r) => r.id))));
  assert.deepEqual(
    marks,
    whole.filter((t) => t.day === day),
  );
});

test("a day's mark drops the side a filter leaves out", () => {
  const [first, second] = rows;
  assert.equal(first.tx, second.tx);
  const both = ticks(morphoFlowMarks(replay, opts, new Set([first.id, second.id])));
  const coll = ticks(morphoFlowMarks(replay, opts, new Set([first.id])));
  assert.notDeepEqual(both, coll);
});

test("over nothing there is no history", () => {
  assert.equal(morphoFlowMarks(replay, opts, new Set()), null);
});

test("the last life has its own dates, peaks and seizures", () => {
  assert.equal(morphoLastLife([]), null);
  const closed = morphoFlowEvents(load("closed").timeline.events, 1);
  const only = morphoLastLife(closed);
  assert.deepEqual([only.from, only.to, only.reopened], [closed[0].ts, closed.at(-1).ts, false]);
  assert.deepEqual([only.seizures, only.before], [2, null]);
  // Its first five rows open, borrow twice, then repay and withdraw all.
  const first = morphoLastLife(rows.slice(0, 5));
  assert.deepEqual([first.from, first.to], [rows[0].ts, rows[4].ts]);
  // The whole of it opened again.
  const again = morphoLastLife(rows);
  assert.deepEqual([again.from, again.to, again.reopened], [rows[5].ts, null, true]);
  assert.equal(again.seizures, 1);
  // A position emptied by a liquidation and opened again: that one is before.
  const DAYS = 40 * DAY;
  const twice = [
    ...closed,
    ...rows.slice(0, 5).map((r) => ({ ...r, ts: r.ts - rows[0].ts + closed.at(-1).ts + DAYS })),
  ];
  const last = morphoLastLife(twice);
  assert.deepEqual([last.seizures, last.before], [0, { seizures: 2, last: closed.at(-1).ts }]);
  assert.equal(last.peakCollateral, first.peakCollateral);
  assert.equal(last.peakDebt, first.peakDebt);
});

/** The `closed` fixture, emptied by its last liquidation, then a life opened and
 *  closed by its owner `after` seconds later. */
const reopenedAfter = (after) => {
  const seized = morphoFlowEvents(load("closed").timeline.events, 1);
  const end = seized.at(-1);
  assert.equal(end.kind, "liquidation");
  const own = rows.slice(0, 5).map((r) => ({ ...r, ts: end.ts + after + (r.ts - rows[0].ts) }));
  return { end, own, life: morphoLastLife([...seized, ...own]) };
};

for (const [when, after] of [
  ["an hour later", 3600],
  ["in the same block", 0],
])
  test(`emptied by a liquidation, opened again ${when} and closed by its owner, a position ended closed`, () => {
    const { end, own, life } = reopenedAfter(after);
    assert.deepEqual([life.from, life.to, life.reopened], [end.ts + after, own.at(-1).ts, true]);
    assert.deepEqual([life.seizures, life.before], [0, { seizures: 2, last: end.ts }]);
    // The peaks are the last life's.
    const alone = morphoLastLife(own);
    assert.deepEqual([life.peakCollateral, life.peakDebt], [alone.peakCollateral, alone.peakDebt]);
    const view = { ...load("closed").position, status: "liquidated", everLiquidated: true };
    assert.equal(morphoLastLifeView(view, life).status, "closed");
  });

test("emptied and opened again in one block, then liquidated, a position ended liquidated", () => {
  const { own } = reopenedAfter(0);
  const seized = morphoFlowEvents(load("closed").timeline.events, 1);
  const again = seized.map((r) => ({ ...r, ts: own.at(-1).ts + (r.ts - seized[0].ts) }));
  const life = morphoLastLife([...own, ...again]);
  assert.deepEqual([life.seizures, life.before, life.reopened], [2, null, true]);
});

test("a supply alone between two loans keeps one life", () => {
  const loan = rows.slice(0, 5);
  const [from, to] = [loan[0].ts, loan.at(-1).ts];
  // The lender's side, held from before the first loan ends until the second has.
  const supply = (id, ts, before, after) => ({
    ...loan[0],
    id,
    ts,
    tx: id,
    kind: after > before ? "supply" : "withdraw",
    collAfter: 0,
    collDelta: 0,
    debtBefore: null,
    debtAfter: 0,
    supplyBefore: before,
    supplyAfter: after,
    assetsDelta: after - before,
  });
  const next = loan.map((r) => ({ ...r, ts: r.ts - from + to + 30 * DAY }));
  const life = morphoLastLife([
    supply("in", from - DAY, 0, 100),
    ...loan,
    ...next,
    supply("out", next.at(-1).ts + DAY, 100, 0),
  ]);
  assert.deepEqual([life.from, life.to, life.reopened], [from - DAY, next.at(-1).ts + DAY, false]);
});

test("the export of a repaid borrower that still supplies says it is open and what it supplies", () => {
  const { position: p, chain, timeline } = load("repaid");
  const view = {
    ...p,
    collateral: 0,
    borrowed: 0,
    peakCollateral: p.peak.collateral,
    peakBorrowed: p.peak.borrowed,
    ...p.activity,
  };
  const md = (o) => morphoPositionToMarkdown({ view, chain, events: timeline.events, generatedAt: new Date(0), ...o });
  const supplies = md({ suppliesOnly: true });
  assert.match(supplies, /\*\*Status:\*\* Open\n- \*\*Borrowing:\*\* Closed/);
  assert.match(supplies, /\*\*Supplied:\*\* [\d,.]+ USDC at a Supply APY of 4\.79% \(at block 26,?685,?460\)/);
  assert.match(supplies, /\*\*Peak collateral:\*\* 10 wstETH/);
  assert.match(md({}), /\*\*Status:\*\* Closed/);
  assert.doesNotMatch(md({}), /Supplied/);
});

test("a row open for its supply alone draws the supply's overview from any live read that finds one", () => {
  const { chain } = load("repaid");
  const of = (blockNumber, rowEmpty) =>
    morphoOverviewOf({ status: "open", newestBlock: 90, rowEmpty, live: { ...chain, blockNumber } });
  assert.equal(of(100, true), "supply");
  assert.equal(of(80, true), "supply");
  assert.equal(of(80, false), "borrow");
});

test("a live read that finds nothing is ahead of an open row only from the newest event on", () => {
  const { chain } = load("repaid");
  const of = (o = {}, status = "open", newestBlock = 90) =>
    morphoLiveEmpty({
      status,
      newestBlock,
      live: { ...chain, blockNumber: 100, collateralRaw: "0", borrowSharesRaw: "0", supplySharesRaw: "0", ...o },
    });
  assert.equal(of(), true);
  assert.equal(of({ blockNumber: 89 }), false);
  assert.equal(of({ chainStale: true }), false);
  assert.equal(of({ supplySharesRaw: "1000001" }), false);
  // Dust shares are no supply, as the index judges them.
  assert.equal(of({ supplySharesRaw: "1000000" }), true);
  assert.equal(of({ collateralRaw: "1" }), false);
  assert.equal(of({}, "closed"), false);
  assert.equal(of({}, "open", null), false);
  assert.equal(morphoLiveEmpty({ status: "open", newestBlock: 90, live: null }), false);
});

test("the overview follows what the live read holds", () => {
  const live = { blockNumber: 100, collateralRaw: "0", borrowSharesRaw: "0", supplySharesRaw: "0", chainStale: false };
  const of = (status, l, newestBlock = 90) => morphoOverviewOf({ status, live: l && { ...live, ...l }, newestBlock });
  const supply = { supplySharesRaw: "1000001" };
  for (const status of ["closed", "liquidated"]) {
    assert.equal(of(status, supply), "supply");
    assert.equal(of(status, {}), "closed");
    // A failed or stale read leaves the index's word.
    assert.equal(of(status, null), "closed");
    assert.equal(of(status, { ...supply, chainStale: true }), "closed");
    assert.equal(of(status, { ...supply, collateralRaw: "1" }), "borrow");
    assert.equal(of(status, { ...supply, borrowSharesRaw: "1000001" }), "borrow");
    // Dust shares are no debt, as the index judges them.
    assert.equal(of(status, { borrowSharesRaw: "1000000" }), "closed");
    // A read from before the position's newest event does not reopen it.
    assert.equal(of(status, { collateralRaw: "1" }, 101), "closed");
  }
  assert.equal(of("open", { ...supply, collateralRaw: "1" }), "borrow");
  assert.equal(of("open", supply), "supply");
  assert.equal(of("open", supply, 101), "borrow");
  assert.equal(of("open", null), "borrow");
  assert.equal(of(null, supply, null), "supply");
  assert.equal(of(null, { collateralRaw: "1" }, null), "borrow");
  assert.equal(of(null, {}, null), null);
  assert.equal(of(null, null, null), null);
  const { position, chain } = load("repaid");
  assert.equal(morphoOverviewOf({ status: position.status, live: chain, newestBlock: 0 }), "supply");
});

test("a fixture answers for its own position alone, with the market id's 0x or without", async () => {
  assert.equal(morphoPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(morphoPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  assert.ok(await readMorphoPageFixture(file("sample"), sample.positionId));
  assert.ok(await readMorphoPageFixture(file("sample"), `0x${sample.positionId}`));
  assert.equal(await readMorphoPageFixture(file("sample"), load("closed").positionId), null);
});

test("the sample is in the producer's units, so its overview's figures are the reader's arithmetic", () => {
  const c = sample.chain;
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-6, `${a} vs ${b}`);
  // lib/sources/chain/morpho-position.ts: raw slots over the tokens' decimals,
  // the LLTV and the rates as fractions, the figures from them.
  near(c.collateral, Number(c.collateralRaw) / 10 ** c.collateralDecimals);
  near(
    c.currentDebt,
    (Number(c.borrowSharesRaw) * Number(c.totalBorrowAssetsRaw)) /
      Number(c.totalBorrowSharesRaw) /
      10 ** c.loanDecimals,
  );
  near(c.ltv, c.currentDebt / (c.collateral * c.oraclePrice));
  near(c.healthFactor, c.lltv / c.ltv);
  near(c.supplyApr, c.borrowApr * c.utilization * (1 - c.fee));
  near(morphoApy(c.borrowApr), Math.exp(c.borrowApr) - 1);
  assert.ok(c.lltv < 1 && c.borrowApr < 1);
});

test("the market read's wait ends on a stale answer, on none and on a failure, and takes none of them", async () => {
  const reads = {
    stale: async () => ({ ...sample.chain, chainStale: true }),
    none: async () => null,
    failed: () => Promise.reject(new Error("fetchMorphoPosition failed: 502")),
  };
  for (const [name, read] of Object.entries(reads)) {
    const got = [];
    await new Promise((done) => {
      startLiveRead(read, {
        answer: () => got.push("answer"),
        settled: () => {
          got.push("settled");
          done();
        },
      });
    });
    assert.deepEqual(got, ["settled"], name);
  }
});

// The replay is shared with Lido Lend (lib/lido-lend/flows.ts): a change made
// for one must leave the other's figures as they were.
test("the samples' lifetime flows are the figures they were", () => {
  const digest = (name) => {
    const { timeline, prices, position, chain } = load(name);
    const o = { ...opts, lltv: position?.lltv ?? opts.lltv, now: chain?.timestamp ?? opts.now };
    const flows = morphoFlowEvents(timeline.events, 1, new Map(prices ?? []));
    const drawn = [true, false].map((nearOnly) => morphoFlowTimeline(flows, { ...o, nearOnly }));
    // The events' counts and dates (`plain`) are the receipts', and a line's
    // `flow` says whether the bars count it, `lastFrom` names what the last
    // point rests on, and `words` are the notes' sentences: no figure in any.
    const figures = JSON.stringify(drawn, (key, value) =>
      ["plain", "flow", "lastFrom", "words"].includes(key) ? undefined : value,
    );
    return createHash("sha256").update(figures).digest("hex").slice(0, 12);
  };
  assert.deepEqual(Object.fromEntries(["sample", "closed", "repaid", "supply"].map((n) => [n, digest(n)])), {
    sample: "bf9c036cd232",
    closed: "30d8a1d93fb5",
    repaid: "d6aa59a23f89",
    supply: "95cb9b4f84ce",
  });
});

test("without the live read the chart's last point is estimated, and a closed position's is not", () => {
  const { timeline, position, chain } = load("sample");
  const flows = morphoFlowEvents(timeline.events, 1, new Map());
  const o = { ...opts, lltv: position.lltv, now: chain.timestamp };
  assert.equal(morphoFlowTimeline(flows, { ...o, live: null }).lastFrom, "estimated");
  const { collateral: coll, currentDebt: debt, supply } = chain;
  assert.equal(morphoFlowTimeline(flows, { ...o, live: { coll, debt, supply: supply ?? 0 } }).lastFrom, undefined);
  const closed = morphoFlowEvents(load("closed").timeline.events, 1, new Map());
  assert.equal(morphoFlowTimeline(closed, { ...opts, live: null }).lastFrom, undefined);
});

test("the Markdown's interest is the debt before less the previous row's stored debt, and the served one across a folder", async () => {
  const { markdownHistoryScope } = await import(ROOT + "lib/shared/markdown-history.ts");
  const { withHeldDebt } = await import(ROOT + "lib/morpho/held-debt.ts");
  const { position: p, chain, timeline } = load("sample");
  const view = { ...p, peakCollateral: p.peak.collateral, peakBorrowed: p.peak.borrowed, ...p.activity };
  const at = timeline.events.findIndex((e, i) => i > 0 && e.context.data.interestSincePrevious);
  const events = timeline.events.map((e, i) =>
    i === at
      ? { ...e, context: { ...e.context, data: { ...e.context.data, interestSincePrevious: "7777", debtLast: "1" } } }
      : e,
  );
  const cell = (history) =>
    morphoPositionToMarkdown({ view, chain, events, history, generatedAt: new Date(0) })
      .split("\n")
      .filter((l) => /^\| \d+ \|/.test(l))
      [at].split(" | ")[7];
  const { debtBefore } = events[at].context.data;
  const stored = events[at - 1].context.data.debtAfter;
  const n = (s) => Number(s.replace(/[^\d.-]/g, ""));
  assert.ok(Math.abs(n(cell(undefined)) - (Number(debtBefore) - Number(stored))) < 0.01, cell(undefined));
  // A folder of three between the two rows: the export does not hold the previous one.
  const folder = { ordinalFirst: at + 1, ordinalLast: at + 3, count: 3, firstAt: 1, lastAt: 2 };
  assert.equal(n(cell(markdownHistoryScope(undefined, events, [folder]))), 7777);
  // Off a list there is no previous row, and the row stands as served.
  assert.equal(withHeldDebt(events[at].id, events[at].context.data, null).ctx, events[at].context.data);
});

test("the last debt's receipt lists the interest its figure leaves out, one base unit included", async () => {
  const { debtLastProv } = await import(ROOT + "lib/morpho/event-provenance.ts");
  const row = { debtBefore: "12", debtLast: "11.999999" };
  const { inputs } = debtLastProv("USDC", { marketId: "0x1" }, row);
  assert.match(inputs.find((i) => i.label.startsWith("interest")).value, /^0\.000001 USDC$/);
});
