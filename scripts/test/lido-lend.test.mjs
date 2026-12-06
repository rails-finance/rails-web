// Lido Lend's lib: the position id, the server's rows → events and the view,
// the summary's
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

const { lidoLendView } = await import("../../lib/lido-lend/view.ts");

test("the borrower's timeline: rows as served, the view in human units; activation moves no collateral", () => {
  const t = buildLidoLendTimeline(fixtureTimeline(A.borrower));
  assert.ok(t);
  assert.equal(t.positionId, `${M.id}-${A.borrower}`);
  const rows = (kind) => t.events.filter((e) => e.actionType === kind).map((e) => e.context.data);
  const view = (kind) => rows(kind).map((r) => lidoLendView(r, M));
  // The context is the server's row: raw integers, the side and the role.
  const [settleRow] = rows("settle");
  assert.equal(settleRow.side, "borrow");
  assert.equal(settleRow.role, "borrower");
  assert.equal(settleRow.coll, "-4100000000000000000");
  const [activating] = view("collateral_activating");
  assert.equal(activating.collateralAfter, "100");
  assert.equal(activating.activation.activating, "100");
  assert.equal(activating.activation.amount, "100");
  assert.ok(activating.activation.unlockTime > 0);
  assert.equal(activating.moves, "none");
  const [settle] = view("settle");
  assert.equal(settle.settle.role, "borrower");
  assert.equal(settle.settle.borrowAssetsCanceled, "5");
  assert.equal(settle.settle.seizedAssets, "4.1");
  assert.equal(settle.settle.counterparty, A.lender);
  assert.equal(settle.debtAfter, "105");
  assert.equal(settle.collateralAfter, "95.9");
  // The activation steps carry no token flow; the settlement's collateral leaves.
  assert.equal(t.events.find((e) => e.actionType === "collateral_activated").flows.length, 0);
  const sf = t.events.find((e) => e.actionType === "settle").flows;
  assert.deepEqual(
    sf.map((f) => [f.tokenSymbol, f.direction, f.amountFormatted]),
    [["wstETH", "out", 4.1]],
  );
  assert.equal(view("paused")[0].control.pauseSeconds, 21 * 86_400);
  assert.equal(view("supply_cap_set").length, 0, "the cap was set before the borrower's first block");
});

test("the vault's story: a depositor's fallback exit settles through the vault, which lends in the core", () => {
  const dep = buildLidoLendTimeline(fixtureTimeline(A.depositor));
  const kinds = dep.events.filter((e) => e.context.data.side === "vault").map((e) => e.actionType);
  assert.deepEqual(kinds, [
    "vault_transfer_in",
    "vault_deposit",
    "vault_transfer_out",
    "vault_withdraw",
    "fallback_exit",
  ]);
  const exit = lidoLendView(dep.events.find((e) => e.actionType === "fallback_exit").context.data, M);
  assert.equal(exit.fallbackExit.assetsWithdrawn, "30");
  assert.equal(exit.fallbackExit.collateralSeized, "2");
  // Each token leg of the exit's transaction is drawn on one row only.
  const exitTx = dep.events.find((e) => e.actionType === "fallback_exit").txHash;
  const legs = dep.events
    .filter((e) => e.txHash === exitTx)
    .flatMap((e) => e.flows.map((f) => `${e.actionType}:${f.tokenSymbol}`));
  assert.deepEqual(legs.sort(), ["fallback_exit:wstETH", "vault_withdraw:WETH"]);
  const last = lidoLendView(dep.events.filter((e) => e.context.data.side === "vault").at(-1).context.data, M);
  assert.equal(last.vaultSharesAfter, "0");
  const vault = buildLidoLendTimeline(fixtureTimeline(A.vault));
  const vs = lidoLendView(vault.events.find((e) => e.actionType === "settle").context.data, M);
  assert.equal(vs.settle.role, "lender");
  assert.equal(vs.settle.counterparty, A.liquidated);
  assert.equal(vs.supplyChange, "-2.439");
});

test("the summary merges an owner's sides and prices shares at the market's totals", () => {
  const p = lidoLendSummary(fixturePositions({ user: A.borrower }).rows);
  assert.ok(p);
  assert.equal(p.status, "open");
  assert.deepEqual(p.sides, ["borrow"]);
  assert.equal(p.borrow.collateral.text, "115.9");
  assert.equal(p.borrow.debt.text, "105");
  assert.equal(p.borrow.settled, true);
  assert.equal("split" in p, false);
  const lender = lidoLendSummary(fixturePositions({ user: A.lender }).rows);
  assert.equal(lender.lend.supplied.text, "145");
  const vault = lidoLendSummary(fixturePositions({ user: A.vault }).rows);
  assert.equal(vault.isVault, true);
  assert.equal(vault.lend.supplied.text, "767.561");
  const dep = lidoLendSummary(fixturePositions({ user: A.depositor }).rows);
  assert.equal(dep.vault.status, "settled");
  assert.equal(dep.status, "settled");
  const banned = fixturePositions({ user: A.banned }).rows;
  assert.equal(banned[0].banned, false, "the ban was cleared");
});

test("the listing fixture filters by status and side and sorts by last activity", () => {
  const open = fixturePositions({ status: ["open"] });
  assert.ok(open.rows.every((r) => r.status === "open"));
  const ended = fixturePositions({ status: ["closed", "liquidated", "settled"] });
  assert.deepEqual(
    ended.rows.map((r) => `${r.owner}:${r.side}:${r.status}`).sort(),
    [`${A.banned}:borrow:closed`, `${A.liquidated}:borrow:liquidated`, `${A.depositor}:vault:settled`].sort(),
  );
  assert.deepEqual(
    fixturePositions({ side: ["vault"] })
      .rows.map((r) => r.owner)
      .sort(),
    [A.depositor, A.holder].sort(),
  );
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
      const s = lidoLendExplanation(lidoLendView(e.context.data, M));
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

test("the position card renders the collateral total and the debt from fixtures, with no split", () => {
  assert.match(rendered.card, /Collateral/);
  assert.match(rendered.card, /Debt/);
  assert.doesNotMatch(rendered.card, /active ·/);
});

test("each event card renders its timeline head from fixtures", () => {
  assert.match(rendered.events.settle, /Settled/);
  assert.match(rendered.events.collateral_activating, /Activation started/);
  assert.match(rendered.events.frozen, /Market frozen/);
  assert.match(rendered.events.fallback_exit, /Fallback exit/);
  assert.match(rendered.events.vault_deposit, /Deposited in the vault/);
});

test("a core action's card draws the activation steps of its transaction as lines, numbered by both logs", () => {
  const add = rendered.merged.supply_collateral;
  assert.match(add, /Added collateral/);
  assert.match(add, /data-lido-lend-rider="collateral_activating"[^>]*>Activation started: can activate from /);
  const borrow = rendered.merged.borrow;
  assert.match(borrow, /Borrowed/);
  assert.match(
    borrow,
    /data-lido-lend-rider="collateral_activated"[^>]*>100 wstETH activated, so it could back this loan\./,
  );
  // A lone card draws no line.
  assert.doesNotMatch(rendered.events.supply_collateral, /data-lido-lend-rider/);
});

test("the merged row: one card, and each member after the first carries one event-<id> anchor", () => {
  const { html, ids } = rendered.rows.merged;
  const count = (id) => html.split(`id="event-${id}"`).length - 1;
  // The timeline anchors the row on its first member.
  assert.equal(count(ids[0]), 0);
  for (const id of ids.slice(1)) assert.equal(count(id), 1, id);
  assert.match(html, /data-anatomy="T14·lido-lend"/);
  assert.equal(html.split("data-lido-lend-rider=").length - 1, 1);
  assert.match(html, /Borrowed/);
});

test("a run whose core action a filter hid draws its steps as their own cards in one row", () => {
  const { html, ids } = rendered.rows.noCore;
  const count = (id) => html.split(`id="event-${id}"`).length - 1;
  assert.equal(count(ids[0]), 0);
  assert.equal(count(ids[1]), 1);
  assert.match(html, /Held as dust/);
  assert.match(html, /Activation started/);
  assert.doesNotMatch(html, /data-lido-lend-rider=/);
  assert.doesNotMatch(html, /T14·lido-lend/);
});

test("a 503 with the code LIDO_LEND_HISTORY_INCOMPLETE is the history still loading; another 503 is not", async () => {
  const { isIncompleteAnswer } = await import("../../lib/lido-lend/loading.ts");
  const res = (status, body) => new Response(JSON.stringify(body), { status });
  assert.equal(await isIncompleteAnswer(res(503, { error: "seeding", code: "LIDO_LEND_HISTORY_INCOMPLETE" })), true);
  assert.equal(await isIncompleteAnswer(res(503, { error: { code: "LIDO_LEND_HISTORY_INCOMPLETE" } })), true);
  assert.equal(await isIncompleteAnswer(res(503, { code: "upstream" })), false);
  assert.equal(await isIncompleteAnswer(res(404, { code: "LIDO_LEND_HISTORY_INCOMPLETE" })), false);
  assert.equal(await isIncompleteAnswer(res(503, { code: "incomplete" })), false);
});

test("the market page's reads: only the history-still-loading answer is soft", async () => {
  const { LidoLendHistoryLoading, nullWhileLoading } = await import("../../lib/lido-lend/loading.ts");
  let told = 0;
  const onLoading = () => {
    told += 1;
  };
  assert.equal(await nullWhileLoading(Promise.resolve(7), onLoading), 7);
  assert.equal(await nullWhileLoading(Promise.reject(new LidoLendHistoryLoading()), onLoading), null);
  assert.equal(told, 1);
  const boom = Object.assign(new Error("upstream 502"), { status: 502 });
  await assert.rejects(nullWhileLoading(Promise.reject(boom), onLoading), /upstream 502/);
  assert.equal(told, 1);
});

test("an outside actor is named: the liquidator, a lender settling, a third party's vault exit; the owner's own actions are not", async () => {
  const { lidoLendActor } = await import("../../lib/lido-lend/view.ts");
  const liq = buildLidoLendTimeline(fixtureTimeline(A.liquidated));
  const actorOf = (t, kind) =>
    lidoLendActor(lidoLendView(t.events.find((e) => e.actionType === kind).context.data, M), t.account);
  assert.equal(actorOf(liq, "liquidation"), "0x" + "f1".repeat(20));
  // The vault is the settle's caller; the depositor's account sent the exit.
  assert.equal(actorOf(liq, "settle"), A.depositor);
  assert.equal(actorOf(liq, "supply_collateral"), null);
  const dep = buildLidoLendTimeline(fixtureTimeline(A.depositor));
  assert.equal(actorOf(dep, "fallback_exit"), null, "the depositor's own exit");
  const row = dep.events.find((e) => e.actionType === "fallback_exit").context.data;
  const other = "0x" + "99".repeat(20);
  const third = lidoLendView({ ...row, tx_from: other, caller: other }, M);
  assert.equal(lidoLendActor(third, A.depositor), other);
});

test("a fallback exit's first sentence follows what it paid and what it settled", () => {
  const row = buildLidoLendTimeline(fixtureTimeline(A.depositor)).events.find((e) => e.actionType === "fallback_exit")
    .context.data;
  const say = (detail) => lidoLendExplanation(lidoLendView({ ...row, detail: { ...row.detail, ...detail } }, M));
  const W = (v) => (BigInt(v) * BigInt(10) ** BigInt(18)).toString();
  const both = say({ assetsWithdrawn: W(30), collateralSeized: W(2) });
  assert.match(
    both[0],
    /paid 30 WETH from free liquidity and settled the rest against borrowers the controller selects\./,
  );
  assert.match(both[1], /cancelled .* of debt and paid 2 wstETH/);
  const liquid = say({ assetsWithdrawn: W(30), collateralSeized: "0", sharesSettled: "0", debtCanceled: "0" });
  assert.match(liquid[0], /paid 30 WETH from free liquidity, which covered the whole exit\./);
  assert.ok(
    liquid.every((l) => !/settle/i.test(l)),
    liquid.join(" "),
  );
  const none = say({ assetsWithdrawn: "0", collateralSeized: W(2) });
  // Shares settled or debt cancelled count as a settlement with no collateral seized.
  for (const d of [
    { sharesSettled: W(1), debtCanceled: "0" },
    { sharesSettled: "0", debtCanceled: W(1) },
  ]) {
    const lines = say({ assetsWithdrawn: W(30), collateralSeized: "0", ...d });
    assert.match(lines[0], /and settled the rest against borrowers the controller selects\./);
    assert.match(lines[1], /^The settlement cancelled .* of debt\.$/);
  }
  assert.match(none[0], /had no free liquidity and settled the whole exit against borrowers the controller selects\./);
  assert.ok(none.every((l) => !/paid 0/.test(l)));
});

test("control changes: a cap of 0 is removed, a cap is exact, and the server's 1,000 cap is flagged", async () => {
  const { controlChangeWords, LIDO_LEND_MAX_CONTROL_CHANGES } = await import("../../lib/lido-lend/rows.ts");
  const L = { symbol: "WETH", decimals: 18 };
  const cap = (raw) =>
    controlChangeWords(
      { kind: "supply_cap_set", block_number: "1", block_timestamp: null, tx: "0x", supply_cap: raw },
      L,
    );
  assert.equal(cap("0"), "Supply cap removed");
  assert.equal(cap("1500500000000000000000"), "Supply cap set to 1,500.5 WETH");
  assert.equal(
    controlChangeWords({ kind: "frozen", block_number: "1", block_timestamp: null, tx: "0x" }, L),
    "Market frozen",
  );
  const c = fixtureMarketControls();
  assert.equal(lidoLendMarketView(M, null, c).controls.capped, false);
  const many = { ...c, changes: Array.from({ length: LIDO_LEND_MAX_CONTROL_CHANGES }, () => c.changes[0]) };
  assert.equal(lidoLendMarketView(M, null, many).controls.capped, true);
});
