/* The LlamaLend position page: what its strip marks under a filter
 * (lib/llamalend/flows.ts), its fixtures (lib/llamalend/position-page-fixture.ts),
 * what the AMM's trades cost the latest loan (lib/llamalend/economics.ts) and
 * what its notice says of each live read. */
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

const { llamalendFlowEvents, llamalendFlowFacts, llamalendFlowMarks, llamalendFlowReplay, llamalendFlowTimeline } =
  await import(ROOT + "lib/llamalend/flows.ts");
const { assetsAt, buildFlowModel, stateAt } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { LLAMALEND_PAGE_FIXTURE_NAMES, llamalendPageFixturePath, readLlamalendPageFixture } = await import(
  ROOT + "lib/llamalend/position-page-fixture.ts"
);
const { llamalendSoftLiq } = await import(ROOT + "lib/llamalend/economics.ts");
const { llamalendLastLoan } = await import(ROOT + "lib/llamalend/event-figures.ts");
const { bandPrices } = await import(ROOT + "lib/llamalend/band-math.ts");

const DAY = 86_400;
const file = (name) => path.join(REPO, "scripts/fixtures/llamalend-position-page", `${name}.json`);
const load = (name) => JSON.parse(fs.readFileSync(file(name), "utf8"));
const sample = load("sample");
const { chain, position } = sample;
const events = sample.timeline.events;
const rows = llamalendFlowEvents(events);
const opts = {
  collSymbol: "WETH",
  debtSymbol: "crvUSD",
  now: events.at(-1).timestamp + 20 * DAY,
  open: true,
  live: { price: chain.priceOracle, coll: chain.collateral, debt: chain.debt, converted: chain.converted },
};
const replay = llamalendFlowReplay(rows, opts);
/** The marks as the page places them: each with its calendar day. */
const ticks = (t) => {
  const m = buildFlowModel(t);
  return m.ticks.map((x) => ({ ...x, day: x.day + m.start / (DAY * 1000) }));
};
const marks = (list) => llamalendFlowMarks(replay, opts, new Set(list.map((r) => r.id)));
const whole = ticks(llamalendFlowTimeline(rows, opts));

test("a row with no price takes one within 7 days and names its day, else none, and never today's", () => {
  const at = (day, price) => ({
    ...rows[2],
    id: `d${day}`,
    tx: `t${day}`,
    ts: rows[2].ts + day * DAY,
    block: day,
    price,
  });
  const list = [at(0, 3000), at(7, null), at(20, null), at(40, 2000)];
  const rp = llamalendFlowReplay(list, { ...opts, now: list[3].ts + DAY });
  assert.deepEqual(
    rp.replayed.map((r) => [r.price, r.priceFrom]),
    [
      [3000, "row"],
      [3000, "nearest"],
      [null, "none"],
      [2000, "row"],
    ],
  );
  assert.equal(rp.replayed[1].near, Math.floor(list[0].ts / DAY));
  // Unpriced a day ago, with today's price in hand.
  const late = llamalendFlowReplay([at(0, 3000), at(30, null)], { ...opts, now: rows[2].ts + 31 * DAY });
  assert.equal(late.replayed[1].price, null);
});

test("a row past the blocks the page asks for says it was not asked for, a failed one that it was not read", () => {
  const bare = events.map((e, i) => {
    const raw = Object.fromEntries(Object.entries(e.context.data.raw).filter(([k]) => !/AtBlock$|Before$/.test(k)));
    if (i === 0) delete raw.debtAfter;
    return { ...e, context: { ...e.context, data: { ...e.context.data, raw } } };
  });
  const blocks = bare.map((e) => e.blockNumber).sort((a, b) => a - b);
  const said = (asked, prices) => {
    const rp = llamalendFlowReplay(llamalendFlowEvents(bare, prices, null, asked), opts);
    const t = llamalendFlowTimeline(llamalendFlowEvents(bare, prices, null, asked), opts);
    return { why: t.days.flatMap((d) => d.unsure ?? []).map((u) => u.why), facts: llamalendFlowFacts(rp) };
  };
  // Every block asked for and none answered.
  const failed = said(new Set(blocks));
  assert.ok(failed.why.length > 0);
  assert.ok(failed.why.every((w) => !/ask/.test(w)));
  assert.equal(failed.facts.notAsked, 0);
  // The newest alone asked for, and answered.
  const past = said(new Set(blocks.slice(-1)), new Map([[blocks.at(-1), 2000]]));
  const why = past.why.join("\n");
  assert.match(
    why,
    /WETH has no figure at an event where the page did not ask for the AMM's oracle price at the block, and read none within 7 days of it\. It asks for the newest 36 blocks the server has not stored\./,
  );
  assert.match(
    why,
    /Balances at this row not asked for: .* The page asks for the newest 36 blocks not stored\. The next row/,
  );
  assert.equal(past.facts.notAsked, blocks.length - 1);
  // One within 7 days of a price names its day and the reason.
  bare[1].timestamp = bare[0].timestamp + 3 * DAY;
  const near = said(new Set(blocks.slice(0, 1)), new Map([[blocks[0], 2000]]));
  assert.equal(near.facts.pricing.nearest, 1);
  assert.match(near.why.join("\n"), /the nearest: the page did not ask for the one at the event's block\./);
});

test("a row before another in its block says why its balances are unknown, whatever the page asked for", () => {
  const bare = events.slice(0, 2).map((e) => {
    const raw = Object.fromEntries(Object.entries(e.context.data.raw).filter(([k]) => !/AtBlock$|Before$/.test(k)));
    return { ...e, blockNumber: 1000, context: { ...e.context, data: { ...e.context.data, raw } } };
  });
  delete bare[0].context.data.raw.debtAfter;
  for (const asked of [undefined, new Set(), new Set([1000])]) {
    const t = llamalendFlowTimeline(llamalendFlowEvents(bare, null, null, asked), opts);
    const why = t.days.flatMap((d) => d.unsure ?? []).map((u) => u.why);
    const said = why.filter((w) => w.startsWith("Balances"));
    assert.ok(said.length > 0);
    assert.ok(
      said.every((w) => /not known: it states none, and they can be read only at the end of its block/.test(w)),
    );
  }
});

test("an event with no price near it leaves its collateral line with no figure and the debt as it was", () => {
  const f = load("unpriced");
  const t = llamalendFlowTimeline(llamalendFlowEvents(f.timeline.events), opts);
  const legs = (x) => x.days.flatMap((d) => d.legs ?? []);
  const was = llamalendFlowTimeline(rows, opts);
  const gone = legs(t).filter((l) => l.usd == null);
  assert.equal(gone.length, 1);
  assert.equal(gone[0].symbol, "WETH");
  assert.deepEqual(
    legs(t).filter((l) => l.symbol === "crvUSD"),
    legs(was).filter((l) => l.symbol === "crvUSD"),
  );
  assert.equal(t.live.collateralUsd, was.live.collateralUsd);
  const day = Math.floor(f.timeline.events[3].timestamp / DAY);
  assert.deepEqual(t.priceStands.coll, [[day, null]]);
  assert.match(
    t.days
      .flatMap((d) => d.unsure ?? [])
      .map((u) => u.why)
      .join(),
    /nor one within 7 days/,
  );
});

test("with no price today, collateral the AMM sold since the last event has a line with no figure", () => {
  const last = replay.replayed.at(-1);
  const now = last.ev.ts + 30 * DAY;
  const t = llamalendFlowTimeline(rows, { ...opts, now, live: { ...opts.live, price: null, coll: last.coll - 1 } });
  const sold = t.live.pending.find((p) => p.symbol === "WETH");
  assert.equal(sold.usd, null);
  const m = buildFlowModel(t);
  const line = (stop) => stateAt(m, stop).collateral.bar.find((s) => s.key === sold.bucket);
  assert.deepEqual(line(m.liveStop).unpriced, ["WETH"]);
  assert.ok(assetsAt(m, m.liveStop).held, "the live stop's assets still add up");
});

test("over every event the marks are the whole history's", () => {
  assert.deepEqual(ticks(marks(rows)), whole);
});

test("over some events the marks are those events' days and sides, as in the whole history", () => {
  const some = rows.filter((r) => r.kind === "repay" || r.kind === "liquidation");
  assert.equal(some.length, 2);
  const days = new Set(some.map((r) => Math.floor(r.ts / DAY)));
  assert.deepEqual(
    ticks(marks(some)),
    whole.filter((t) => days.has(t.day)),
  );
});

test("over nothing there is no history", () => {
  assert.equal(marks([]), null);
});

test("a fixture answers for its own borrower and market alone", async () => {
  assert.equal(llamalendPageFixturePath("sample", { NODE_ENV: "production" }, REPO), null);
  assert.equal(llamalendPageFixturePath("other", { NODE_ENV: "development" }, REPO), null);
  const other = `0x${"9".repeat(40)}`;
  for (const name of LLAMALEND_PAGE_FIXTURE_NAMES) {
    assert.equal(llamalendPageFixturePath(name, { NODE_ENV: "development" }, REPO), file(name));
    const { controller, user } = load(name);
    assert.ok(await readLlamalendPageFixture(file(name), controller, user));
    assert.equal(await readLlamalendPageFixture(file(name), other, user), null);
    assert.equal(await readLlamalendPageFixture(file(name), controller, other), null);
  }
});

test("a fixture answers every read the page makes at a block", () => {
  for (const name of LLAMALEND_PAGE_FIXTURE_NAMES) {
    const { timeline, reads } = load(name);
    for (const e of timeline.events) {
      const at = reads.states[e.blockNumber];
      assert.equal(at?.block, e.blockNumber, `${name} ${e.id}`);
      assert.equal(at.priceOracleRaw ?? undefined, e.context.data.raw.priceAtBlock);
    }
  }
});

test("the sample is in the producer's units: its band edges are the AMM's formula and its ratios the reader's", () => {
  const near = (a, b) => assert.ok(Math.abs(Number(a) / Number(b) - 1) < 1e-6, `${a} vs ${b}`);
  const band = bandPrices(...[chain.A, chain.basePriceRaw, chain.n1, chain.n2].map(BigInt));
  near(chain.pUpRaw, band.pUpRaw);
  near(chain.pDownRaw, band.pDownRaw);
  near(chain.health, chain.priceOracle / chain.pUp);
  assert.ok(chain.priceOracle < chain.pUp && chain.priceOracle > chain.pDown);
});

test("what the AMM sold is the latest loan's, though a liquidation ended the one before", () => {
  const loan = llamalendLastLoan(events, true);
  assert.equal(loan.before.liquidations, 1);
  const windowed = { events, opening: null };
  // 20 + 2 deposited in the loan, 17.5 held.
  const parts = { deposited: 22, withdrawn: 0, held: 17.5 };
  const soft = llamalendSoftLiq(position, loan.rows, windowed);
  assert.deepEqual(soft, { lost: null, sold: 4.5, over: "loan", parts });
  // Nothing converted now: the same gap is a loss.
  const back = llamalendSoftLiq({ ...position, converted: 0 }, loan.rows, windowed);
  assert.deepEqual(back, { lost: 4.5, sold: null, over: "loan", parts });
});

test("a loan a liquidator took part of states neither figure", () => {
  const loan = llamalendLastLoan(events, true);
  const part = {
    ...events[1],
    context: {
      protocol: "llamalend",
      data: { ...events[1].context.data, collateralAfter: undefined, debtAfter: undefined },
    },
  };
  assert.deepEqual(llamalendSoftLiq(position, [...loan.rows, part], { events, opening: null }), {
    lost: null,
    sold: null,
    over: "loan",
    parts: null,
  });
});

test("without the whole history the figures wait for the opening balance, and the liquidations it counts end them", () => {
  const later = events.slice(-1);
  assert.deepEqual(llamalendSoftLiq(position, null, { events: later, opening: null }), {
    lost: null,
    sold: null,
    over: "position",
    parts: null,
  });
  const opening = {
    flows: [{ legs: { collateralAdded: "22000000000000000000", collateralWithdrawn: "0", collateralTaken: "0" } }],
  };
  const whole = { events: later, opening };
  assert.equal(llamalendSoftLiq({ ...position, liquidationCount: 0 }, null, whole).sold, 4.5);
  assert.equal(llamalendSoftLiq(position, null, whole).sold, null);
});

let rendered = null;
const NOTICE = () =>
  (rendered ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/llamalend-position-page.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const ids = (html) => [...html.matchAll(/data-notice-line="([a-z-]+)"/g)].map((m) => m[1]);
const text = (html) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const cautions = (html) => /data-notice-caution/.test(html);

test("the notice says nothing over a loan above its bands, a read still out or a closed position", () => {
  for (const name of ["above", "waiting", "closed"]) assert.equal(NOTICE()[name], "", name);
});

test("a failed read and a health not read are named, in the plain tone", () => {
  const n = NOTICE();
  assert.deepEqual(ids(n.failed), ["unread"]);
  assert.deepEqual(ids(n.stale), ["unread"]);
  assert.deepEqual(ids(n.noHealth), ["health-unread"]);
  // The overview says it, under the balances (`liveDiffers`).
  assert.equal(n.noLoan, "");
  for (const name of ["failed", "stale", "noHealth"]) assert.equal(cautions(n[name]), false, name);
});

test("inside and below its bands a loan is warned of what the AMM's trades cost it", () => {
  const n = NOTICE();
  assert.deepEqual(ids(n.inside), ["inside", "sold"]);
  assert.match(text(n.inside), /The AMM has sold 4\.5 WETH from this loan and not bought it back\./);
  assert.match(
    text(n.insideWindowed),
    /Over this position’s loans the AMM has sold 4\.5 WETH and not bought it back\./,
  );
  assert.deepEqual(ids(n.untraded), ["inside"]);
  assert.deepEqual(ids(n.below), ["below", "sold"]);
  for (const name of ["inside", "untraded", "below"]) assert.equal(cautions(n[name]), true, name);
});

test("health close to 0 is said beside what lowers it, and plainly above the bands", () => {
  const n = NOTICE();
  assert.deepEqual(ids(n.nearInside), ["near-zero", "inside", "sold"]);
  assert.equal(cautions(n.nearInside), true);
  assert.deepEqual(ids(n.near), ["near-zero"]);
  assert.equal(cautions(n.near), false);
});

test("health below 0 comes first, with the shortfall where there is one and its lenders in a lend market", () => {
  const n = NOTICE();
  assert.deepEqual(ids(n.liquidatable), ["liquidatable", "inside", "sold"]);
  assert.deepEqual(ids(n.short), ["liquidatable", "shortfall", "inside", "sold"]);
  assert.deepEqual(ids(n.shortLend), ["liquidatable", "shortfall", "bad-debt", "inside", "sold"]);
  assert.equal(cautions(n.short), true);
});

test("trades that are over are stated plainly: what is still converted, or what was lost and over which history", () => {
  const n = NOTICE();
  assert.deepEqual(ids(n.stillConverted), ["still-converted"]);
  assert.match(
    text(n.stillConverted),
    /holds [\d.,K]+ crvUSD for 4\.5 WETH it sold from this loan and has not bought back\./,
  );
  assert.match(
    text(n.stillConvertedWindowed),
    /for 4\.5 WETH it sold over this position’s loans and has not bought back\./,
  );
  assert.deepEqual(ids(n.lost), ["lost"]);
  assert.deepEqual(ids(n.lostDust), ["lost"]);
  assert.match(text(n.lost), /This loan has lost 0\.8 WETH/);
  assert.match(text(n.lostWindowed), /This position has lost 0\.8 WETH/);
  for (const name of ["stillConverted", "lost"]) assert.equal(cautions(n[name]), false, name);
});

test("the flows' Learn more says who the interest goes to by the market's kind, and nothing where it is not known", () => {
  const n = NOTICE();
  assert.match(n.noteMint, /scrvUSD savers and veCRV lockers/);
  assert.doesNotMatch(n.noteMint, /market's lenders/);
  assert.match(n.noteLend, /market's lenders/);
  assert.doesNotMatch(n.noteUnknown, /goes to/);
  for (const text of [n.noteMint, n.noteLend, n.noteUnknown]) assert.match(text, /raises the prices of the bands/);
});

const flat = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");

test("a part-converted loan's collateral is both amounts and their total, on every surface", () => {
  const { part, notDollars } = NOTICE().held;
  // 17.5 WETH at 2,400 and the 10,600 crvUSD converted from it.
  assert.equal(part.usd, 52_600);
  assert.match(
    flat(part.overview),
    /holds 17\.50 WETH and 10\.6K crvUSD the AMM converted from it, worth 52\.6K crvUSD together, against 44\.0K crvUSD of debt\. Its health is 4\.21%\./,
  );
  for (const html of [part.overview, part.listing]) {
    assert.match(html, /data-llamalend-converted/);
    assert.match(flat(html), /and 10\.6K .*converted/);
    assert.match(flat(html), /\$52,600/);
    assert.ok(!/\$42,000/.test(flat(html)));
  }
  assert.equal(part.share[0].value, "$52,600");
  // No dollar figure where the market borrows another token.
  assert.equal(notDollars.usd, null);
  assert.equal(notDollars.share[0].value, "17.50 WETH + 10.6K CRV");
  assert.match(flat(notDollars.listing), /and 10\.6K .*converted/);
});

test("a wholly converted loan's collateral is what the AMM holds for it", () => {
  const { all } = NOTICE().held;
  assert.equal(all.usd, 50_000);
  assert.match(
    flat(all.overview),
    /holds 50\.0K crvUSD, all of its WETH converted by the AMM, against 44\.0K crvUSD of debt\./,
  );
  assert.match(flat(all.listing), /50\.0K .*all converted from WETH.*\$50,000/);
  assert.equal(all.share[0].value, "$50,000");
});

test("with nothing converted, or a dust balance, the collateral stands alone", () => {
  const { nothing, dust } = NOTICE().held;
  for (const at of [nothing, dust]) {
    assert.equal(at.usd, 42_000);
    assert.match(flat(at.overview), /holds 17\.50 WETH of collateral and 44\.0K crvUSD of debt\./);
    assert.ok(!/data-llamalend-converted/.test(at.overview + at.listing));
    assert.equal(at.share[0].value, "$42,000");
  }
});

test("each figure the notice states carries its receipt", () => {
  const n = NOTICE();
  const receipts = (html) => (html.match(/data-prov-covered=/g) ?? []).length;
  assert.deepEqual([n.inside, n.stillConverted, n.lost, n.short, n.near].map(receipts), [1, 2, 1, 3, 0]);
});
