// Each family's reads of an account's events, over two transactions of one
// block whose log numbers run against the chain's order: the first
// transaction's log is 9, the second's 2 (lib/shared/event-order.ts). Real
// saved histories where one holds the case, made-up rows elsewhere.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
// next build resolves `server-only` to its own guard; under plain node it is a no-op.
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export const resolve = (s, c, next) =>
        s === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(s, c);`,
    ),
);

const BLOCK = 26_000_000;
const TX1 = `0x${"b1".repeat(32)}`;
const TX2 = `0x${"a2".repeat(32)}`;
const T = 1_760_000_000;
const WALLET = `0x${"11".repeat(20)}`;
const fixture = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));

/** An event at log `log` of a transaction in BLOCK, `block` past it. */
const event = (id, tx, txIndex, protocol, data, more = {}) => ({
  id,
  txHash: tx,
  blockNumber: BLOCK,
  ...(txIndex == null ? {} : { txIndex }),
  timestamp: T,
  wallet: WALLET,
  actionType: data.eventType,
  actionLabel: "",
  flows: [],
  etherscanUrl: "",
  context: { protocol, data },
  ...more,
});

// ── Aave V3 and SparkLend ──
const { aaveV3Neighbours } = await import("../../lib/aave-v3/event-neighbours.ts");
const { aaveFamilyHoldings } = await import("../../lib/aave-v3/market-notes.ts");
const { aaveV3FlowEvents } = await import("../../lib/aave-v3/flows-timeline.ts");
const { emodeSwitchEvents, withEmodeRows, withEmodeServedRows } = await import("../../lib/aave-v3/account-switches.ts");
const { sparkRowsToEvents } = await import("../../lib/sources/api/spark-timeline.ts");
const { sparkLives } = await import("../../lib/spark/lives.ts");

const POOL = `0x${"cc".repeat(20)}`;
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const aaveBorrow = (tx, txIndex, log, before, after, protocol = "aave-v3") =>
  event(
    `borrow:${POOL}:${tx}:${log}`,
    tx,
    txIndex,
    protocol,
    {
      eventType: "borrow",
      reserve: USDC,
      reserveSymbol: "USDC",
      amount: String(after - before),
      debtBefore: String(before),
      debtAfter: String(after),
      price: "1",
      raw: {},
    },
    { flows: [{ token: USDC, symbol: "USDC", direction: "in", amountFormatted: String(after - before) }] },
  );

test("SparkLend: the saved block 23729244 reads its transaction 17 before its transaction 216", () => {
  const f = fixture("spark-flow-legs");
  const metas = new Map(Object.entries(f.tokens).map(([address, t]) => [address, { address, ...t, named: true }]));
  const c = f.cases.find((x) => x.rows.some((r) => r.block_number === "23729244"));
  const { events } = sparkRowsToEvents(c.rows, c.wallet, metas);
  const inBlock = events.filter((e) => e.blockNumber === 23729244);
  assert.deepEqual([...new Set(inBlock.map((e) => e.txIndex))], [17, 216]);
  // Folder members come after the listed rows, so the reads take them in any order.
  for (const list of [events, [...events].reverse()]) {
    const at = aaveV3Neighbours(list);
    for (const e of inBlock)
      assert.equal(at.get(e.id).previous.blockNumber, e.txIndex === 17 ? 23724347 : 23729244, e.id);
    const second = inBlock.find((e) => e.txIndex === 216);
    assert.equal(at.get(second.id).previous.txHash, inBlock.find((e) => e.txIndex === 17).txHash);
  }
});

test("Aave V3: the second of two borrows in a block is the debt held after it", () => {
  const rows = [aaveBorrow(TX1, 4, 9, 0, 100), aaveBorrow(TX2, 7, 2, 100, 150)];
  for (const list of [rows, [...rows].reverse()]) {
    const touches = aaveFamilyHoldings(list);
    assert.deepEqual(
      touches.map((t) => t.held.map((h) => h.amount)),
      [[100], [150]],
    );
    assert.deepEqual(
      aaveV3FlowEvents(list, { [USDC]: 1 }).events.map((e) => e.id),
      rows.map((e) => e.id),
    );
  }
});

test("SparkLend: an account emptied and supplied again in one block is open", () => {
  const row = (tx, txIndex, log, kind, supplies) =>
    event(`${kind}:${tx}:${log}`, tx, txIndex, "spark", { eventType: kind, allSupplies: supplies, allDebts: [] });
  const start = { ...row(`0x${"c3".repeat(32)}`, 0, 1, "supply", [{}]), blockNumber: BLOCK - 9000, timestamp: T - 9e6 };
  const lives = sparkLives([start, row(TX1, 4, 9, "withdraw", []), row(TX2, 7, 2, "supply", [{}])]);
  assert.equal(lives.at(-1).to, null);
});

test("an e-mode change sits in its transaction's place", () => {
  const rows = [aaveBorrow(TX1, 4, 9, 0, 100), aaveBorrow(TX2, 7, 2, 100, 150)];
  const change = (tx, transactionIndex, more = {}) =>
    emodeSwitchEvents(
      WALLET,
      [{ blockNumber: BLOCK, timestamp: T, txHash: tx, logIndex: 300, transactionIndex, fromId: 0, toId: 1, ...more }],
      "aave-v3",
      1,
    );
  const TX3 = `0x${"d4".repeat(32)}`;
  const kinds = (list) => list.map((e) => `${e.actionType} ${e.txIndex}`);
  const served = (list) => list.map((event) => ({ kind: "event", event }));
  const both = (add) => [
    kinds(withEmodeRows(rows, add)),
    kinds(withEmodeServedRows(served(rows), add).map((r) => r.event)),
  ];
  // Between the two, though its block-wide log number is past both.
  for (const got of both(change(TX3, 6))) assert.deepEqual(got, ["borrow 4", "emode 6", "borrow 7"]);
  // In the second borrow's transaction: after it on the block-wide number,
  // before it once the api states the number the rows are counted in.
  for (const got of both(change(TX2, 7))) assert.deepEqual(got, ["borrow 4", "borrow 7", "emode 7"]);
  for (const got of both(change(TX2, 7, { rowLogIndex: 1 })))
    assert.deepEqual(got, ["borrow 4", "emode 7", "borrow 7"]);
  // A page that lists newest first keeps its direction.
  const older = { ...aaveBorrow(`0x${"e5".repeat(32)}`, 1, 1, 0, 0), blockNumber: BLOCK - 5 };
  assert.deepEqual(kinds(withEmodeRows([rows[1], rows[0], older], change(TX3, 6))), [
    "borrow 7",
    "emode 6",
    "borrow 4",
    "borrow 1",
  ]);
});

// ── Fluid, read through tsx (event-order-families.render.mjs) ──
const fluidOperate = (tx, txIndex, log, col, debt) =>
  event(`operate:${tx.slice(2)}:${log}:9041`, tx, txIndex, "fluid", {
    eventType: "operate",
    colAfter: col,
    debtAfter: debt,
  });
const fluidRows = [
  { ...fluidOperate(`0x${"c3".repeat(32)}`, 1, 5, "10", "0"), blockNumber: BLOCK - 100 },
  fluidOperate(TX1, 4, 9, "10", "4000"),
  fluidOperate(TX2, 7, 2, "10", "6000"),
  { ...fluidOperate(`0x${"d4".repeat(32)}`, 3, 1, "10", "5000"), blockNumber: BLOCK + 100 },
];
const morphoRow = (tx, txIndex, log, kind) => event(`${tx}:${log}`, tx, txIndex, "morpho", { eventType: kind });
const morphoRows = [morphoRow(TX1, 4, 9, "borrow"), morphoRow(TX2, 7, 2, "repay")];
const unplaced = (list) => list.map(({ txIndex: _, ...e }) => e);
const rendered = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/test/event-order-families.render.mjs",
      JSON.stringify({
        fluid: [fluidRows, [...fluidRows].reverse()],
        // With the transaction index, and as the api answers without it (oldest first).
        morpho: [[...morphoRows].reverse(), unplaced(morphoRows)],
      }),
    ],
    { cwd: new URL("../../", import.meta.url), encoding: "utf8" },
  ),
);

test("Fluid: each row's previous balances are the ones the chain left", () => {
  for (const pairs of rendered.fluid)
    assert.deepEqual(
      fluidRows.map((e) => pairs.find(([id]) => id === e.id)?.[3] ?? null),
      [null, "0", "4000", "6000"],
    );
});

// ── Maple ──
const { buildMapleTimeline } = await import("../../lib/sources/api/maple-timeline.ts");
const { mapleHoldings, mapleRowTimes, mapleSinceLastEvent } = await import("../../lib/maple/row-times.ts");

test("Maple: the saved block 24322396 ends at its queue fill, transaction 124", () => {
  const saved = fixture("maple-flows").fixtures.find((f) => f.rows.some((r) => r.block_number === "24322396"));
  // The wallet's page as it stood after that block.
  const rows = saved.rows.filter((r) => Number(r.block_number) <= 24322396);
  const fill = rows.find((r) => r.block_number === "24322396" && r.action === "request_fill");
  const { events } = buildMapleTimeline(rows, saved.wallet);
  const pool = events.at(-1).context.data.pool;
  const live = { pool, symbol: "", assetSymbol: "USDC", currentValue: 656_179.296171, shares: 1, escrowedShares: 0 };
  for (const list of [events, [...events].reverse()]) {
    const [since] = mapleSinceLastEvent(list, [], new Set(), [live], () => ({ blockNumber: 24329596 }));
    assert.equal(since.claimThen, Number(fill.value_after) / 1e6);
    assert.equal(since.interest.toFixed(6), "100.000000");
  }
});

test("Maple: a holding emptied and begun again in one block is held", () => {
  const row = (tx, txIndex, log, kind, shares) =>
    event(`${kind}:${tx.slice(2)}:${log}`, tx, txIndex, "maple", {
      eventType: kind,
      pool: "syrupusdc",
      sharesAfter: String(shares),
      escrowAfter: "0",
      raw: { rateAssets: "11", rateShares: "10" },
    });
  const start = { ...row(`0x${"c3".repeat(32)}`, 0, 1, "deposit", 5), blockNumber: BLOCK - 9, timestamp: T - 90 };
  const rows = [start, row(TX1, 4, 9, "withdraw", 0), row(TX2, 7, 2, "deposit", 8)];
  assert.deepEqual(
    mapleHoldings(rows)
      .get("syrupusdc")
      .stretches.map((s) => s.toAt),
    [T, null],
  );
  // An unopened folder stands after the rows of its last block.
  const folder = { responseId: "f", lastBlock: BLOCK, lastAt: T + 1, legs: [{ asset: "syrupusdc" }] };
  const after = { ...row(`0x${"d4".repeat(32)}`, 0, 1, "deposit", 9), blockNumber: BLOCK + 5, timestamp: T + 60 };
  assert.equal(mapleRowTimes([...rows, after], [folder]).get(after.id).prevAt, T + 1);
});

// ── Morpho, read through tsx ──
test("Morpho: the event before a repayment is the borrow of the block's earlier transaction", () => {
  for (const at of rendered.morpho) {
    assert.equal(at[morphoRows[0].id].prev, undefined);
    assert.equal(at[morphoRows[1].id].prev.kind, "borrow");
  }
});

// ── Lido Lend ──
const { lidoLendFlowEvents } = await import("../../lib/lido-lend/flows.ts");
const { lidoLendSideLife } = await import("../../lib/lido-lend/life.ts");
const { WETH_WSTETH_MARKET } = await import("../../lib/lido-lend/deployment.ts");

test("Lido Lend: a lender who withdraws and supplies again in one block holds the second supply", () => {
  const weth = (n) => `${n}000000000000000000`;
  const row = (tx, txIndex, log, src, before, after, more = {}) => ({
    id: `${tx}:${log}:lend`,
    ts: T,
    block: BLOCK,
    tx,
    owner: WALLET,
    row: {
      src,
      side: "lend",
      tx,
      log_index: log,
      tx_index: txIndex,
      supply: weth(after - before),
      ssh_after: weth(after),
      supply_value_before: weth(before),
      supply_value_after: weth(after),
    },
    ...more,
  });
  const rows = [
    row(`0x${"c3".repeat(32)}`, 0, 1, "supply", 0, 10, { ts: T - 9e6, block: BLOCK - 9000 }),
    row(TX1, 4, 9, "withdraw", 10, 0),
    row(TX2, 7, 2, "supply", 0, 25),
  ];
  // An api that does not serve the index answers oldest first.
  const unserved = rows.map((f) => ({ ...f, row: { ...f.row, tx_index: undefined } }));
  for (const list of [rows, [...rows].reverse(), unserved]) {
    const flows = lidoLendFlowEvents(list, WETH_WSTETH_MARKET);
    assert.deepEqual(
      flows.map((e) => e.supplyAfter),
      [10, 0, 25],
    );
    assert.equal(lidoLendSideLife(list, "lend", true, WETH_WSTETH_MARKET).from, T);
  }
});

// ── Compound V3 ──
const compound = await import("../../lib/compound/row-facts.ts");

test("Compound V3: an Ethereum account's rows read as the api lists them, with the index or without", () => {
  const row = (tx, txIndex, log, more = {}) =>
    event(`${tx}-${log}`, tx, txIndex, "compound-v3", { eventType: "supply", market: "usdc" }, more);
  const made = [
    row(`0x${"c3".repeat(32)}`, 0, 1, { blockNumber: BLOCK - 9 }),
    row(TX1, 4, 9),
    row(TX1, 4, 11),
    row(TX2, 7, 2),
    row(`0x${"d4".repeat(32)}`, 3, 1, { blockNumber: BLOCK + 9 }),
  ];
  const saved = fixture("compound-v3-flows").fixtures.map((f) =>
    f.events.map((e) => ({ ...e, txHash: e.id.slice(0, 66) })),
  );
  assert.ok(saved.flat().length > 0);
  for (const list of [made, unplaced(made), ...saved]) {
    // The api's order, block by block: what the page read before the shared order.
    const served = [...list].sort((a, b) => a.blockNumber - b.blockNumber);
    const last = new Map();
    const byId = compound.previousEventById(list);
    for (const e of served) {
      const market = e.context.data.market;
      assert.equal(byId.get(e.id)?.id, last.get(market)?.id, e.id);
      last.set(market, e);
    }
  }
  const byTx = compound.previousEventByTx(made);
  assert.equal(byTx.get(TX1).id, made[0].id);
  assert.equal(byTx.get(TX2).id, made[2].id);
  assert.equal(byTx.get(made[4].txHash).id, made[3].id);
});

// ── Liquity V2, Liquity V1 and the forks ──
const { replayLiquity } = await import("../../lib/shared/liquity-flows.ts");

test("Liquity: a block's second rate change is the rate in force, whatever the id's separator", () => {
  const change = (tx, log, block, rate, sep) => ({
    id: `${tx}${sep}${log}`,
    ts: T + block,
    block,
    tx,
    kind: "owner",
    collBefore: 10,
    collAfter: 10,
    debtBefore: 5000,
    debtAfter: 5000,
    collOp: 0,
    debtOp: 0,
    upfrontFee: 0,
    collFromRedist: 0,
    debtFromRedist: 0,
    surplus: 0,
    price: 2000,
    rate,
    fee: 0,
  });
  for (const sep of ["_", "-"]) {
    const open = { ...change(`0x${"c3".repeat(32)}`, 1, 100, 5, sep), collBefore: 0, debtBefore: 0 };
    const events = [open, change(TX1, 9, 200, 7, sep), change(TX2, 2, 200, 3, sep)];
    assert.deepEqual(
      replayLiquity(events).map((r) => r.ev.rate),
      [5, 7, 3],
    );
  }
});

// ── Sky savings: log numbers count the whole block, and the page lists newest first ──
const { skyDaysFromEvents } = await import("../../lib/sky-savings/flows.ts");

test("Sky savings: a day ends at the shares its last event left", () => {
  const row = (tx, log, eventType, usds, sharesAfter) =>
    event(`${tx}:${log}`, tx, null, "sky-savings", { eventType, usds, sharesAfter, chi: "1" });
  const deposits = [row(TX1, 40, "deposit", "100", "100"), row(TX2, 210, "deposit", "50", "150")];
  for (const list of [deposits, [...deposits].reverse()]) {
    const [day] = skyDaysFromEvents(list, 2);
    assert.deepEqual([day.deposited, day.sharesAfter], ["150", "150"]);
  }
});
