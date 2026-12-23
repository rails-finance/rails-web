// The Maker vault page's parts that read the flows replay and the fixture file:
// the chart's strip over some of the events (`makerFlowMarks`), the last life
// (`makerLife`), and the fixture switch.
//
// The vaults are the ones scripts/verify/verify-makerdao-flows.ts holds the
// replay to.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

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

const { makerFlowEvents, makerFlowMarks, replayMaker } = await import("@/lib/makerdao/flows");
const { makerLife } = await import("@/lib/makerdao/life");
const { MAKER_FIXTURE_NAMES, makerFixturePath, readMakerFixture } = await import(
  "@/lib/makerdao/position-page-fixture"
);

const VAULTS = JSON.parse(
  readFileSync(path.join(REPO, "scripts/verify/fixtures/makerdao-flows.json"), "utf8"),
).fixtures;
const vault = (name) => VAULTS.find((f) => f.name === name);
const DAY = 86_400;

function replayed(name, returned = new Set()) {
  const f = vault(name);
  return replayMaker(makerFlowEvents(f.events, returned), {
    collSymbol: f.events[0].context.data.collateralSymbol,
    debtSymbol: "DAI",
    now: 1_790_892_000,
    live: null,
    daily: null,
  });
}
/** The first deposit after the vault's liquidation. */
function firstBack(name) {
  const events = vault(name).events;
  const grab = events.findIndex((e) => e.context.data.eventType === "grab");
  return events.slice(grab + 1).find((e) => Number(e.context.data.dink) > 0).id;
}

test("the strip marks only the days of the rows left", () => {
  const rows = replayed("open-fee");
  const some = rows.filter((_, i) => i % 2 === 0);
  const got = makerFlowMarks(rows, new Set(some.map((r) => r.ev.id)), "ETH", "DAI");
  assert.equal(got.totalEvents, some.length);
  assert.deepEqual(
    got.days.map((d) => d.day),
    [...new Set(some.map((r) => Math.floor(r.ev.ts / DAY)))],
  );
});

test("a day of the strip holds the whole history's figures", () => {
  const rows = replayed("open-fee");
  const all = makerFlowMarks(rows, new Set(rows.map((r) => r.ev.id)), "ETH", "DAI");
  const last = rows[rows.length - 1];
  const one = makerFlowMarks(rows, new Set([last.ev.id]), "ETH", "DAI");
  const day = all.days.find((d) => d.day === one.days[0].day);
  assert.deepEqual(one.days[0].balances, day.balances);
});

test("no row left draws no strip", () => {
  assert.equal(makerFlowMarks(replayed("open-fee"), new Set(), "ETH", "DAI"), null);
});

test("a vault its liquidation ended closes there, its leftover put back and taken out", () => {
  const name = "liquidated-returned";
  const rows = replayed(name, new Set([firstBack(name)]));
  const grab = rows.find((r) => r.ev.kind === "grab");
  const life = makerLife(rows);
  assert.equal(life.from, rows[0].ev.ts);
  assert.equal(life.to, grab.ev.ts);
  assert.equal(life.grabs, 1);
  assert.equal(life.seized, 72.5);
  assert.ok(life.fee > 0);
});

test("a vault used again after its liquidation is in a new life", () => {
  const name = "liquidated-reopened";
  const rows = replayed(name, new Set([firstBack(name)]));
  const grab = rows.find((r) => r.ev.kind === "grab");
  assert.ok(makerLife(rows).from > grab.ev.ts);
});

test("each fixture answers for its own vault alone, and on no production deployment", async () => {
  const dev = { NODE_ENV: "development" };
  for (const name of MAKER_FIXTURE_NAMES) {
    const file = makerFixturePath(name, dev, REPO);
    const { vault: own } = JSON.parse(readFileSync(file, "utf8"));
    assert.ok((await readMakerFixture(file, own)).events.length > 0, name);
    assert.equal(await readMakerFixture(file, "1"), null, name);
    assert.equal(makerFixturePath(name, { NODE_ENV: "production", VERCEL_ENV: "production" }, REPO), null, name);
  }
  assert.equal(makerFixturePath("unlisted", dev, REPO), null);
});
