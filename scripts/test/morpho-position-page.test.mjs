/* The Ethereum Morpho position page: what its strip marks under a filter, a
 * closed position's lives (lib/morpho/flows.ts), and its fixtures
 * (lib/morpho/position-page-fixture.ts). */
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

const { morphoClosedLives, morphoFlowEvents, morphoFlowMarks, morphoFlowReplay, morphoFlowTimeline } = await import(
  ROOT + "lib/morpho/flows.ts"
);
const { buildFlowModel } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { morphoPageFixturePath, readMorphoPageFixture } = await import(ROOT + "lib/morpho/position-page-fixture.ts");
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

test("lives are known only for a history that ends empty", () => {
  assert.equal(morphoClosedLives(rows), null);
  const closed = morphoFlowEvents(load("closed").timeline.events, 1);
  assert.deepEqual(morphoClosedLives(closed), [{ from: closed[0].ts, to: closed.at(-1).ts }]);
  // Its first five rows open, borrow twice, then repay and withdraw all.
  assert.deepEqual(morphoClosedLives(rows.slice(0, 5)), [{ from: rows[0].ts, to: rows[4].ts }]);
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
