// Lido Lend's lib: the position id, the raw → event transform, the summary's
// share maths and the explanation's words, over the fixtures
// (lib/lido-lend/fixtures.ts); then the cards rendered from them, through tsx
// (lido-lend.render.mjs). The lib imports extensionless, so a registered
// resolver adds the `.ts`. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { LIDO_LEND_POSITION_ID, lidoLendMarket, lidoLendPositionId, splitLidoLendPositionId, WETH_WSTETH_MARKET } =
  await import("../../lib/lido-lend/deployment.ts");
const { buildLidoLendTimeline, lidoLendMarketView, lidoLendSummary, units } = await import(
  "../../lib/lido-lend/rows.ts"
);
const { FIXTURE_ACCOUNTS, fixtureMarketControls, fixtureMarketState, fixturePositions, fixtureTimeline } = await import(
  "../../lib/lido-lend/fixtures.ts"
);
const { lidoLendExplanation } = await import("../../lib/lido-lend/words.ts");

const M = WETH_WSTETH_MARKET;
const A = FIXTURE_ACCOUNTS;

test("a position id is the market id and the account, split back on the first hyphen", () => {
  const id = lidoLendPositionId(M.id.toUpperCase().replace("0X", "0x"), A.borrower);
  assert.equal(id, `${M.id}-${A.borrower}`);
  assert.ok(LIDO_LEND_POSITION_ID.test(id));
  assert.deepEqual(splitLidoLendPositionId(id), { market: M.id, account: A.borrower });
  assert.equal(lidoLendMarket(M.id.slice(2))?.id, M.id);
  assert.equal(lidoLendMarket("0x" + "00".repeat(32)), undefined);
});

test("units is exact and trims trailing zeros", () => {
  assert.equal(units(BigInt("1020300000000000000000"), 18), "1020.3");
  assert.equal(units(BigInt("-4100000000000000000"), 18), "-4.1");
  assert.equal(units(BigInt(0), 18), "0");
});

test("the borrower's timeline: activation moves no collateral, settlement moves both sides", () => {
  const t = buildLidoLendTimeline(fixtureTimeline(A.borrower));
  assert.ok(t);
  assert.equal(t.positionId, `${M.id}-${A.borrower}`);
  const by = (kind) => t.events.filter((e) => e.actionType === kind).map((e) => e.context.data);
  const [activating] = by("collateral_activating");
  assert.equal(activating.collateralAfter, "100");
  assert.equal(activating.activatingCollateralAfter, "100");
  assert.equal(activating.activeCollateralAfter, "0");
  const [activated] = by("collateral_activated");
  assert.equal(activated.activeCollateralAfter, "100");
  assert.equal(activated.activatingCollateralAfter, "0");
  const [settle] = by("settle");
  assert.equal(settle.settle.role, "borrower");
  assert.equal(settle.settle.borrowAssetsCanceled, "5");
  assert.equal(settle.settle.seizedAssets, "4.1");
  assert.equal(settle.debtAfter, "105");
  assert.equal(settle.collateralAfter, "95.9");
  // The activation steps carry no token flow; the settlement's collateral leaves.
  assert.equal(t.events.find((e) => e.actionType === "collateral_activated").flows.length, 0);
  const sf = t.events.find((e) => e.actionType === "settle").flows;
  assert.deepEqual(
    sf.map((f) => [f.tokenSymbol, f.direction, f.amountFormatted]),
    [["wstETH", "out", 4.1]],
  );
  assert.equal(by("paused")[0].control.pauseSeconds, 21 * 86_400);
});

test("the summary prices shares at the market's totals and keeps the controller's split", () => {
  const rows = fixturePositions({ user: A.borrower }).rows;
  const p = lidoLendSummary(rows[0]);
  assert.ok(p);
  assert.equal(p.status, "open");
  assert.equal(p.collateral.text, "115.9");
  assert.equal(p.split.active.text, "95.9");
  assert.equal(p.split.activating.text, "20");
  assert.ok(p.split.unlockTime > 0);
  assert.equal(p.debt.text, "105");
  const lender = lidoLendSummary(fixturePositions({ user: A.lender }).rows[0]);
  assert.equal(lender.supplied.text, "145");
  const vault = lidoLendSummary(fixturePositions({ user: A.vault }).rows[0]);
  assert.equal(vault.isVault, true);
  assert.equal(vault.supplied.text, "767.561");
});

test("the listing fixture filters by status and sorts by last activity", () => {
  const open = fixturePositions({ status: ["open"] });
  assert.ok(open.rows.every((r) => r.status === "open"));
  const closed = fixturePositions({ status: ["closed", "liquidated"] });
  assert.deepEqual(closed.rows.map((r) => r.borrower).sort(), [A.banned, A.liquidated].sort());
  const all = fixturePositions({});
  const blocks = all.rows.map((r) => Number(r.last_block));
  assert.deepEqual(
    blocks,
    [...blocks].sort((a, b) => b - a),
  );
});

test("the market view: totals, utilization and how often each control changed", () => {
  const v = lidoLendMarketView(M, fixtureMarketState(), fixtureMarketControls());
  assert.equal(v.state.supplyAssets.text, "1020.3");
  assert.equal(v.state.borrowAssets.text, "560.51");
  assert.equal(v.state.fee, 0.1);
  assert.ok(Math.abs(v.state.utilization - 560.51 / 1020.3) < 1e-6);
  assert.equal(v.controls.supplyCap.text, "5000");
  assert.deepEqual(v.controls.changes, { frozen: 2, paused: 2, supplyCap: 1 });
  assert.equal(v.controls.settlementEnabled, true);
  const empty = lidoLendMarketView(M, null, null);
  assert.equal(empty.state, null);
  assert.equal(empty.controls, null);
});

test("every kind's explanation is sentences, with no contrast tail", () => {
  for (const account of Object.values(A)) {
    const t = buildLidoLendTimeline(fixtureTimeline(account));
    for (const e of t.events) {
      const s = lidoLendExplanation(e.context.data);
      assert.ok(s.length > 0, `${e.actionType} has an explanation`);
      for (const line of s) {
        assert.match(line, /[.)]$/, `${e.actionType}: "${line}" ends a sentence`);
        assert.doesNotMatch(line, /, not |rather than|honest|footgun|\bfold/i, `${e.actionType}: "${line}"`);
      }
    }
  }
});

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const rendered = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/lido-lend.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("the position card renders the collateral split from fixtures", () => {
  assert.match(rendered.card, /Collateral/);
  assert.match(rendered.card, /95\.90 active · 20\.00 activating/);
  assert.match(rendered.card, /Debt/);
});

test("each event card renders its timeline head from fixtures", () => {
  assert.match(rendered.events.settle, /Settled/);
  assert.match(rendered.events.collateral_activating, /Activation started/);
  assert.match(rendered.events.frozen, /Market frozen/);
  assert.match(rendered.events.fallback_exit, /Fallback exit/);
});

test("a 503 with the code incomplete is the history still loading; another 503 is not", async () => {
  const { isIncompleteAnswer } = await import("../../lib/lido-lend/loading.ts");
  const res = (status, body) => new Response(JSON.stringify(body), { status });
  assert.equal(await isIncompleteAnswer(res(503, { code: "incomplete" })), true);
  assert.equal(await isIncompleteAnswer(res(503, { error: { code: "incomplete" } })), true);
  assert.equal(await isIncompleteAnswer(res(503, { code: "upstream" })), false);
  assert.equal(await isIncompleteAnswer(res(404, { code: "incomplete" })), false);
});
