// Lido Lend's flows, vault, rail map, unlock words and against holding over
// the fixtures (lib/lido-lend/fixtures.ts): the vault's share conversion,
// the rows as Morpho's flows replay reads them, the
// fixture rail answer drawn as Morpho's map, the unlock clause by what holds
// a lot, and the against-holding line in WETH. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
// The wallet module is server-only; next/* resolves to its .js entry.
const stub = `export async function resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(stub)}`);

const { WETH_WSTETH_MARKET: M } = await import("../../lib/lido-lend/deployment.ts");
const {
  FIXTURE_ACCOUNTS: A,
  fixtureTimeline,
  fixturePositions,
  fixtureRail,
} = await import("../../lib/lido-lend/fixtures.ts");
const { vaultAssetsOf, vaultTotalAssets } = await import("../../lib/lido-lend/vault.ts");
const { lidoLendFlowEvents, storedPrice, lidoLendNeedsPrices, lidoLendVaultSupply, lidoLendFlowSums } = await import(
  "../../lib/lido-lend/flows.ts"
);
const { lidoLendUnlockWords, LIDO_MATURING_RULE, LIDO_MATURED_LINE } = await import("../../lib/lido-lend/words.ts");
const { lidoLendAgainstHolding } = await import("../../lib/lido-lend/against-holding.ts");
const { againstHoldingReceipt } = await import("../../lib/shared/against-holding.ts");
const { morphoRailAnswer } = await import("../../lib/morpho/rail-map-answer.ts");
const { buildMorphoRailModel, morphoRailGroups, morphoSlotMarks } = await import("../../lib/morpho/rail-map.ts");
const { lidoLendSummary } = await import("../../lib/lido-lend/rows.ts");
const { morphoFlowReplay, morphoFlowTimeline, MO } = await import("../../lib/morpho/flows.ts");

const E18 = BigInt("1000000000000000000");
const rowsOf = (a) => fixtureTimeline(a).rows;
const flowRows = (a) =>
  rowsOf(a).map((r) => ({
    id: `${r.tx}:${r.log_index}:${r.side}`,
    ts: Number(r.block_timestamp),
    block: Number(r.block_number),
    tx: r.tx,
    owner: a,
    row: r,
  }));

test("vault shares convert as LidoLendERC4626 does, rounded down", () => {
  const rate = { tsa: "1000", tss: "1000000000", vaultSupply: "500", coreShares: "500000000", loanDecimals: 18 };
  // core shares at the totals: 500e6 × 1001 ÷ (1e9 + 1e6), rounded down
  assert.equal(vaultTotalAssets(rate), BigInt(500_000_000 * 1001) / BigInt(1_001_000_000));
  const total = vaultTotalAssets(rate);
  assert.equal(vaultAssetsOf(BigInt(100), rate), (BigInt(100) * (total + BigInt(1))) / BigInt(501));
  assert.equal(vaultAssetsOf(BigInt(1), { ...rate, vaultSupply: null }), null);
});

test("an account that lends directly and through the vault has one supply", () => {
  const vault = flowRows(A.holder);
  const alone = lidoLendFlowEvents(vault, M);
  const first = vault.find((f) => f.row.side === "vault");
  const supply = {
    ...first,
    id: "direct",
    block: first.block - 1,
    tx: "0xdirect",
    row: {
      ...first.row,
      side: "lend",
      src: "supply",
      tx: "0xdirect",
      supply: (E18 * BigInt(3)).toString(),
      supply_value_before: "0",
      supply_value_after: (E18 * BigInt(3)).toString(),
      ssh_after: "3",
    },
  };
  const both = lidoLendFlowEvents([supply, ...vault], M);
  assert.equal(both.length, alone.length + 1);
  assert.deepEqual([both[0].supplyBefore, both[0].supplyAfter], [0, 3]);
  alone.forEach((e, i) => {
    assert.ok(Math.abs(both[i + 1].supplyBefore - e.supplyBefore - 3) < 1e-9);
    assert.ok(Math.abs(both[i + 1].supplyAfter - e.supplyAfter - 3) < 1e-9);
  });
});

/** A direct supply of `weth` just after row `at` of a vault depositor's history. */
const lendAfter = (at, weth, before = 0) => ({
  ...at,
  id: `direct-${at.block}`,
  block: at.block + 1,
  tx: `0xdirect${at.block}`,
  row: {
    ...at.row,
    side: "lend",
    src: "supply",
    tx: `0xdirect${at.block}`,
    block_number: String(at.block + 1),
    supply: (E18 * BigInt(weth)).toString(),
    supply_value_before: (E18 * BigInt(before)).toString(),
    supply_value_after: (E18 * BigInt(before + weth)).toString(),
    ssh_after: "3",
  },
});
const totalsOf = (events) => {
  const sum = {};
  for (const r of morphoFlowReplay(events, REPLAY).replayed)
    for (const l of r.legs) sum[l.bucket] = (sum[l.bucket] ?? 0) + l.amount;
  return sum;
};
const REPLAY = {
  loanSymbol: "WETH",
  collSymbol: "wstETH",
  loanAddress: null,
  collAddress: null,
  lltv: 0.9,
  now: 2e9,
  live: null,
};

test("interest is earned once across both ways of supplying, with one vault row's rate missing or not", () => {
  const vault = flowRows(A.holder).filter((f) => f.row.side === "vault");
  const alone = totalsOf(lidoLendFlowEvents(vault, M));
  const both = totalsOf(lidoLendFlowEvents([...vault, lendAfter(vault[0], 3)], M));
  assert.ok(Math.abs(both[MO.supplied] - alone[MO.supplied] - 3) < 1e-9, "the direct supply is new money");
  assert.ok(Math.abs((both[MO.earned] ?? 0) - (alone[MO.earned] ?? 0)) < 1e-9, "a switch of path earns nothing");
  // No rate on a later row: the chart carries the row before's, marked, and the
  // text's sums leave the move out.
  const bare = { tsa_tx_end: null, tss_tx_end: null, vault_supply_tx_end: null, vault_core_shares_tx_end: null };
  const rows = [
    vault[0],
    {
      ...vault[0],
      id: "bare",
      block: vault[0].block + 1,
      tx: "0xbare",
      row: {
        ...vault[0].row,
        ...bare,
        tx: "0xbare",
        vsh_after: (BigInt(vault[0].row.vsh_after) * BigInt(2)).toString(),
      },
    },
  ];
  const kept = lidoLendFlowEvents([...rows, lendAfter(rows[1], 3)], M);
  assert.ok(kept.every((e) => e.supplyBefore != null && e.supplyAfter != null));
  assert.ok(Math.abs(kept.at(-1).supplyAfter - kept.at(-2).supplyAfter - 3) < 1e-9);
});

test("a vault move with no rate is carried in the chart, marked, and left out of the text's amounts", () => {
  const vault = flowRows(A.holder).filter((f) => f.row.side === "vault");
  const [one] = lidoLendFlowEvents([vault[0]], M);
  const bare = { tsa_tx_end: null, tss_tx_end: null, vault_supply_tx_end: null, vault_core_shares_tx_end: null };
  const twice = (BigInt(vault[0].row.vsh_after) * BigInt(2)).toString();
  // The same deposit again with no rate, and later one with the rate up by a tenth.
  const up = (raw) => ((BigInt(raw) * BigInt(11)) / BigInt(10)).toString();
  const second = { ...vault[0], id: "b", block: one.block + 1, ts: one.ts + 86400, tx: "0xb" };
  const third = { ...vault[0], id: "c", block: one.block + 2, ts: one.ts + 2 * 86400, tx: "0xc" };
  const rows = [
    vault[0],
    { ...second, row: { ...vault[0].row, ...bare, tx: "0xb", vsh_after: twice } },
    {
      ...third,
      row: {
        ...vault[0].row,
        tx: "0xc",
        tsa_tx_end: up(vault[0].row.tsa_tx_end),
        vsh_after: ((BigInt(twice) * BigInt(3)) / BigInt(2)).toString(),
      },
    },
  ];
  const events = lidoLendFlowEvents(rows, M);
  assert.deepEqual(
    events.map((e) => e.carriedRate?.ts ?? null),
    [null, one.ts, null],
  );
  const rp = morphoFlowReplay(events, REPLAY);
  const { sums, unrated } = lidoLendFlowSums(rp.replayed);
  const first = one.supplyAfter;
  assert.ok(Math.abs(sums[MO.supplied] - first * 2.1) < first * 1e-6, "the first and the third deposit alone");
  assert.ok(Math.abs(sums[MO.earned] - first * 0.2) < first * 1e-6, "a tenth on the two deposits before it");
  assert.equal(unrated.rows, 1);
  assert.ok(unrated.into > 0 && unrated.out === 0);
  const marks = morphoFlowTimeline(events, REPLAY).days.flatMap((d) => d.unsure ?? []);
  assert.equal(marks.length, 1);
  assert.match(marks[0].why, /^The vault's rate was not stored for its shares moved on .* valued at the rate of /);
  // With none at all, shares never pass for WETH.
  const [none] = lidoLendFlowEvents([rows[1]], M);
  assert.deepEqual([none.supplyAfter, none.carriedRate.ts], [0, null]);
  // The direct supply's rows then keep their own balances and interest.
  const direct = lendAfter(rows[1], 3);
  const later = lendAfter({ ...rows[1], block: direct.block + 1 }, 1, 4);
  const alone = morphoFlowReplay(lidoLendFlowEvents([rows[1], direct, later], M), REPLAY);
  const without = lidoLendFlowSums(alone.replayed);
  assert.deepEqual([without.sums[MO.supplied], without.sums[MO.earned], without.unrated.noRate], [4, 1, true]);
  assert.equal(unrated.noRate, false);
  assert.equal(lidoLendFlowSums(morphoFlowReplay([one], REPLAY).replayed).unrated, null);
});

test("a vault depositor's supply now is one block's: the index's, with any direct supply", () => {
  const vault = (raw, value) => ({ shares: { raw, n: 0 }, value });
  const at = (p) => lidoLendVaultSupply({ lend: null, vault: null, totalsBlock: 100, ...p });
  assert.equal(at({}), undefined);
  // A closed vault side leaves the direct supply to the head read.
  assert.equal(at({ vault: vault("0", null), lend: { supplied: { n: 3 } } }), undefined);
  assert.deepEqual(at({ vault: vault("5", { n: 2 }), lend: { supplied: { n: 3 } } }), { amount: 5, block: 100 });
  assert.deepEqual(at({ vault: vault("5", { n: 2 }) }), { amount: 2, block: 100 });
  assert.equal(at({ vault: vault("5", null) }), null);
  assert.equal(at({ vault: vault("5", { n: 2 }), lend: { supplied: null } }), null);
  assert.equal(at({ vault: vault("5", { n: 2 }), totalsBlock: null }), null);
});

test("the vault position's value is its shares at the vault's rate", () => {
  const s = lidoLendSummary(fixturePositions({ user: A.holder }).rows);
  assert.ok(s?.vault?.value);
  assert.ok(s.vault.value.n > 20 && s.vault.value.n < 21, String(s.vault.value.n));
});

test("flows: a settlement is marked on both sides, and stored prices are kept", () => {
  const b = lidoLendFlowEvents(flowRows(A.borrower), M);
  const settle = b.find((e) => e.settled === "borrower");
  assert.ok(settle, "the borrower's settlement");
  assert.equal(settle.kind, "repay");
  assert.ok(settle.price > 1.2 && settle.price < 1.23, String(settle.price));
  assert.ok(lidoLendNeedsPrices(b));
  const l = lidoLendFlowEvents(flowRows(A.lender), M);
  assert.equal(l.filter((e) => e.settled === "lender").length, 1);
  assert.ok(!lidoLendNeedsPrices(l));
  const settleRow = rowsOf(A.borrower).find((r) => r.src === "settle");
  assert.equal(storedPrice(settleRow, M), settle.price);
});

test("flows: a fallback exit's settled shares leave on the exit's row", () => {
  const d = lidoLendFlowEvents(flowRows(A.depositor), M);
  const exit = d.find((e) => e.settled === "lender");
  assert.ok(exit);
  assert.ok(Math.abs(exit.assetsDelta + 2.439) < 1e-9);
  assert.ok(d.every((e) => e.supplyBefore != null && e.supplyAfter != null));
});

test("the unlock clause names what holds the lot", () => {
  const t = 1_800_000_000;
  const f = (s) => String(s);
  assert.equal(lidoLendUnlockWords({ heldBy: null, notBefore: t }, f), `can activate from ${t}`);
  assert.equal(lidoLendUnlockWords({ heldBy: "guardian", notBefore: t }, f), "held while guardian strikes stand");
  assert.equal(
    lidoLendUnlockWords({ heldBy: "config", notBefore: t }, f),
    "held until Lido Lend records activation settings",
  );
  assert.equal(
    lidoLendUnlockWords({ heldBy: "guardian_cover", notBefore: t, certainBy: t + 1 }, f),
    `may unlock from ${t} once guardians have reviewed past its end; certain by ${t + 1}`,
  );
  // Guardian cover with no start indexed.
  assert.equal(
    lidoLendUnlockWords({ heldBy: "guardian_cover", notBefore: null, certainBy: t + 1 }, f),
    `may unlock once guardians have reviewed past its end; certain by ${t + 1}`,
  );
  // A not-before time already past, where the caller has a clock.
  assert.equal(lidoLendUnlockWords({ heldBy: null, notBefore: t, now: t + 60 }, f), `its unlock time passed at ${t}`);
  assert.equal(lidoLendUnlockWords({ heldBy: null, notBefore: t, now: t - 60 }, f), `can activate from ${t}`);
  // The default writes the card's time words.
  assert.equal(
    lidoLendUnlockWords({ heldBy: null, notBefore: 1_796_460_540 }),
    "can activate from 5 Dec 2026, 08:49 UTC",
  );
  assert.equal(lidoLendUnlockWords({ heldBy: null, notBefore: t, state: "matured" }, f), LIDO_MATURED_LINE);
  assert.equal(
    LIDO_MATURED_LINE,
    "Rails counts it as active now; the controller records it at the borrower's next action.",
  );
  assert.equal(LIDO_MATURING_RULE.split(". ").length, 2);
  assert.match(LIDO_MATURING_RULE, /guardian strike/);
  assert.equal(lidoLendUnlockWords({ heldBy: "ban", notBefore: t }, f), "never while banned");
  assert.equal(lidoLendUnlockWords({ heldBy: "freeze", notBefore: t }, f), "held while the market is frozen");
  assert.ok(!/footpath|fold|honest/i.test(LIDO_MATURING_RULE));
});

test("the rail fixture draws the Settle route to a station and the vault's routes", () => {
  const a = morphoRailAnswer(fixtureRail(A.depositor));
  assert.equal(a.status, "ok");
  assert.equal(a.vaults.length, 1);
  assert.ok(Object.keys(a.routeTotals).some((k) => k.startsWith("settle:")));
  assert.ok(Object.keys(a.routeTotals).some((k) => k.startsWith("deposit:")));
  const groups = morphoRailGroups(a);
  const model = buildMorphoRailModel(a, { groups, positionHref: (id) => id, vaultHref: (v) => v }, {});
  assert.equal(model.gap, null);
  const b = morphoRailAnswer(fixtureRail(A.borrower));
  const marks = morphoSlotMarks(b, { groups: morphoRailGroups(b), positionHref: (x) => x, vaultHref: (x) => x });
  const act = marks.find((m) => m.id.startsWith("activation:"));
  assert.ok(act, "an activation mark");
  assert.match(act.note, /unlock time passes/);
  const one = fixtureRail(A.borrower, b.rows[0].hash);
  assert.equal(one.rows.length, 1);
  assert.equal(fixtureRail("0x" + "77".repeat(20)), null);
});

test("against holding: in WETH at the oracle's price; hidden on a partial history or a mismatch", () => {
  const rows = rowsOf(A.lender);
  const s = lidoLendSummary(fixturePositions({ user: A.lender }).rows);
  const pos = {
    collateral: { raw: "0", n: 0 },
    debt: { raw: "0", n: 0 },
    supplied: { raw: "0", n: 146 },
    supplyShares: s.lend.supplyShares,
    borrowShares: "0",
  };
  const input = {
    rows,
    market: M,
    head: { block: 26_562_491, timestamp: 1_796_453_399, price: 1.2234, pos },
    index: { collateralRaw: null, borrowShares: null, supplyShares: s.lend.supplyShares },
    indexed: s,
  };
  const r = lidoLendAgainstHolding(input);
  assert.ok(r);
  assert.equal(r.unit.symbol, "WETH");
  const fig = againstHoldingReceipt(r);
  // 200 in; 50 out; 146 held; 4.1 wstETH out at 1.2234: −4 + 5.01594
  assert.ok(Math.abs(fig.usd - (50 + 146 - 200 + 4.1 * 1.2234)) < 1e-6, String(fig.usd));
  assert.match(fig.text, /WETH$/);
  assert.equal(fig.at, "at today's oracle price");
  assert.equal(lidoLendAgainstHolding({ ...input, rows: null }), null);
  assert.equal(lidoLendAgainstHolding({ ...input, head: null }), null);
  assert.equal(lidoLendAgainstHolding({ ...input, index: { ...input.index, supplyShares: "1" } }), null);
  // A holder still in the vault: its deposit in, its shares now in WETH.
  const inVault = (value, more = {}) => ({
    borrow: null,
    lend: null,
    vault: { shares: { raw: "5", n: 0 }, value },
    totalsBlock: 26_562_000,
    ...more,
  });
  const held = lidoLendAgainstHolding({ ...input, rows: rowsOf(A.holder), indexed: inVault({ n: 20.1 }) });
  assert.ok(held);
  assert.equal(againstHoldingReceipt(held).at, "at today's oracle price, with balances at block 26,562,000");
  // With a direct supply and a debt too, every balance is the index's: 3 lent and 2 owed there.
  const mixed = lidoLendAgainstHolding({
    ...input,
    rows: [...rowsOf(A.holder), ...rows],
    indexed: inVault({ n: 20.1 }, { lend: { supplied: { n: 3 } }, borrow: { collateral: { n: 0 }, debt: { n: 2 } } }),
  });
  assert.deepEqual([mixed.tokens[0].symbol, mixed.tokens[0].held, mixed.tokens[0].owed], ["WETH", 23.1, 2]);
  // An event after the balances' block.
  assert.equal(
    lidoLendAgainstHolding({ ...input, rows: rowsOf(A.holder), indexed: inVault({ n: 20.1 }, { totalsBlock: 1 }) }),
    null,
  );
  // A closed vault side leaves the head's balances.
  const closed = lidoLendAgainstHolding({
    ...input,
    indexed: { ...s, vault: { shares: { raw: "0", n: 0 }, value: null } },
  });
  assert.equal(againstHoldingReceipt(closed).at, "at today's oracle price");
  assert.ok(Math.abs(againstHoldingReceipt(held).usd - (20.1 - 20.08)) < 1e-9);
  // Shares received from another address: the flows are not the owner's alone.
  const moved = rowsOf(A.holder).map((r) =>
    r.src === "vault_transfer_in" ? { ...r, detail: { ...r.detail, from: A.depositor } } : r,
  );
  assert.equal(lidoLendAgainstHolding({ ...input, rows: moved, indexed: inVault({ n: 20.1 }) }), null);
  // An unread vault balance.
  assert.equal(lidoLendAgainstHolding({ ...input, rows: rowsOf(A.holder), indexed: inVault(null) }), null);
});

test("the wallet card's split words match the position card's, by what holds the lot", async () => {
  const { lidoLendStoredSummary } = await import("../../lib/wallet/families/lido-lend.ts");
  const t = 1_800_000_000;
  const row = (card) => ({
    chain: "ethereum",
    family: "lido-lend",
    positionId: `borrow:${M.id}-${A.borrower}`,
    owner: A.borrower,
    market: M.id.slice(2),
    status: "open",
    collateral: { amount: "120", symbol: "wstETH" },
    debt: { amount: "105", symbol: "WETH" },
    lastActivityAt: t - 100,
    href: `/ethereum/lido-lend/${M.id}-${A.borrower}`,
    card: {
      side: "borrow",
      market: M.id,
      owner: A.borrower,
      status: "open",
      everLiquidated: false,
      everSettled: false,
      collateralRaw: "120000000000000000000",
      borrowSharesRaw: "105000000000000000000000000",
      supplySharesRaw: "0",
      vaultSharesRaw: "0",
      activatingRaw: "20000000000000000000",
      dustRaw: "0",
      activeRaw: "100000000000000000000",
      activationState: "activating",
      heldBy: null,
      unlockAtEarliest: t,
      unlockCertainBy: null,
      splitAt: t - 500,
      firstBlock: "1",
      lastBlockNumber: "2",
      lastTxHash: null,
      eventCount: 2,
      txCount: 2,
      ...card,
    },
  });
  const words = (card) => {
    const sp = lidoLendStoredSummary(row(card)).borrow.split;
    return lidoLendUnlockWords(
      { heldBy: sp.heldBy, notBefore: sp.notBefore ?? sp.unlockAt, certainBy: sp.certainBy, state: sp.state },
      String,
    );
  };
  assert.equal(words({}), `can activate from ${t}`);
  assert.equal(
    words({ heldBy: "guardian_cover", unlockCertainBy: String(t + 3600) }),
    `may unlock from ${t} once guardians have reviewed past its end; certain by ${t + 3600}`,
  );
  assert.equal(words({ heldBy: "ban", unlockAtEarliest: null }), "never while banned");
  assert.equal(words({ heldBy: "freeze" }), "held while the market is frozen");
  assert.equal(words({ heldBy: "guardian" }), "held while guardian strikes stand");
  assert.equal(words({ heldBy: "config" }), "held until Lido Lend records activation settings");
  // The card's count: actionCount where the api adds it, else the stored log count.
  assert.equal(lidoLendStoredSummary(row({ eventCount: 13, actionCount: 7 })).eventCount, 7);
  assert.equal(lidoLendStoredSummary(row({ eventCount: 13 })).eventCount, 13);
  // State "none": nothing activating, no clause, the split as stored.
  const none = { activationState: "none", activatingRaw: "0", unlockAtEarliest: null };
  assert.equal(words(none), null);
  assert.equal(lidoLendStoredSummary(row(none)).borrow.split.state, "none");
  // A past unlockAtEarliest the server still states as activating.
  const sp0 = lidoLendStoredSummary(row({ unlockAtEarliest: t - 3600 })).borrow.split;
  assert.equal(
    lidoLendUnlockWords({ heldBy: sp0.heldBy, notBefore: sp0.notBefore ?? sp0.unlockAt, now: t }, String),
    `its unlock time passed at ${t - 3600}`,
  );
  // A card from before mig 545: none of the split-now keys.
  const old = row({});
  for (const k of [
    "activationState",
    "heldBy",
    "unlockAtEarliest",
    "unlockCertainBy",
    "splitAt",
    "activatingRaw",
    "dustRaw",
    "activeRaw",
  ])
    delete old.card[k];
  const sOld = lidoLendStoredSummary(old);
  assert.ok(sOld && sOld.borrow);
  assert.equal(sOld.borrow.split, null);
  const matured = {
    activationState: "matured",
    activatingRaw: "0",
    activeRaw: "120000000000000000000",
    unlockAtEarliest: null,
    unlockCertainBy: null,
  };
  assert.equal(words(matured), LIDO_MATURED_LINE);
  const sp = lidoLendStoredSummary(row(matured)).borrow.split;
  assert.equal(sp.activating.n, 0);
  assert.equal(sp.active.n, 120);
});

test("a matured lot: capacity, room and the threshold test count the activating lot as active", async () => {
  const { lidoLendHead } = await import("../../lib/lido-lend/head.ts");
  const { fixtureHeadRaw } = await import("../../lib/lido-lend/fixtures.ts");
  const pos = lidoLendHead(fixtureHeadRaw(A.borrower), M, A.borrower, true).position;
  assert.ok(pos.split.activating.n > 0, "the fixture borrower has an activating lot");
  const g = pos.ifMatured;
  assert.ok(g);
  assert.equal(BigInt(g.active.raw), BigInt(pos.split.active.raw) + BigInt(pos.split.activating.raw));
  assert.ok(BigInt(g.capacity.raw) > BigInt(pos.capacity.raw));
  assert.equal(
    BigInt(g.roomToBorrow.raw),
    BigInt(g.capacity.raw) > BigInt(pos.debt.raw) ? BigInt(g.capacity.raw) - BigInt(pos.debt.raw) : BigInt(0),
  );
  assert.equal(g.belowActivation, false);
});

test("the map's pop-ups: Lido Lend's copy on its map, Morpho's unchanged without it", async () => {
  const { LIDO_LEND_RAIL_COPY } = await import("../../lib/lido-lend/rail-copy.ts");
  const { morphoRailFamily, MORPHO_NOT_COUNTED, MORPHO_RAIL_COPY } = await import(
    "../../lib/morpho/rail-map-family.ts"
  );
  const a = morphoRailAnswer(fixtureRail(A.depositor));
  const groups = morphoRailGroups(a);
  const ctx = { groups, positionHref: (id) => id, vaultHref: (v) => v };
  const lido = buildMorphoRailModel(a, { ...ctx, copy: LIDO_LEND_RAIL_COPY }, {});
  const morpho = buildMorphoRailModel(a, ctx, {});
  const blurbs = (m) => Object.values(m.stations).map((x) => x.blurb);
  const notes = (m) => Object.values(m.lanes).map((x) => x.note);
  for (const t of [...blurbs(lido), ...notes(lido)]) assert.doesNotMatch(t, /Morpho|curator/, t);
  assert.equal(lido.stations["flash-loans"].blurb, LIDO_LEND_RAIL_COPY.flashLoans);
  assert.equal(morpho.stations["flash-loans"].blurb, "Loans taken from Morpho and repaid in one transaction.");
  const v = groups.find((g) => g.kind === "vault");
  assert.match(morpho.stations[`vault:${v.key}`].blurb, /^A MetaMorpho vault/);
  const fam = morphoRailFamily(groups, LIDO_LEND_RAIL_COPY);
  assert.match(fam.notCounted["flash-loans"].short, /Lido Lend flash loans/);
  assert.equal(morphoRailFamily(groups).notCounted, MORPHO_NOT_COUNTED);
  assert.equal(MORPHO_RAIL_COPY.flashLoansNotCounted, MORPHO_NOT_COUNTED["flash-loans"].short);
});

test("the activation mark's line follows the state: matured, dust alone, held", () => {
  const b = fixtureRail(A.borrower);
  const mark = (x) => {
    const j = { ...b, settings: { ...b.settings, activation: b.settings.activation.map((y) => ({ ...y, ...x })) } };
    const a = morphoRailAnswer(j);
    return morphoSlotMarks(a, { groups: morphoRailGroups(a), positionHref: (x) => x, vaultHref: (x) => x }).find((m) =>
      m.id.startsWith("activation:"),
    );
  };
  const matured = mark({ active: false, state: "matured", unlock_at: "2026-12-01T00:00:00.000Z" });
  assert.equal(matured.stateLine, "Active now");
  assert.ok(!matured.off);
  assert.match(matured.note, /^Rails counts it as active now/);
  const dust = mark({ active: false, state: "none", activating_raw: "0", dust_raw: "5" });
  assert.equal(dust.stateLine, "Held as dust, under the amount that starts activation");
  const held = mark({ active: false, state: "activating", held_by: "guardian", activating_raw: "5" });
  assert.equal(held.stateLine, "Activating, held while guardian strikes stand");
  const bare = mark({ active: false, state: "activating", held_by: null, unlock_at: null, activating_raw: "5" });
  assert.equal(bare.stateLine, "Activating");
});

test("the flow receipts cite each family's rail route", () => {
  const a = morphoRailAnswer(fixtureRail(A.borrower));
  const groups = morphoRailGroups(a);
  const ctx = { groups, positionHref: (id) => id, vaultHref: (v) => v };
  return import("../../lib/lido-lend/rail-copy.ts").then(({ LIDO_LEND_RAIL_COPY }) => {
    const vias = (m) => [...JSON.stringify(m).matchAll(/"via":"(GET [^"]+)"/g)].map((x) => x[1]);
    const lido = vias(buildMorphoRailModel(a, { ...ctx, copy: LIDO_LEND_RAIL_COPY }, {}));
    const morpho = vias(buildMorphoRailModel(a, ctx, {}));
    assert.ok(lido.length > 0 && lido.length === morpho.length);
    assert.ok(
      lido.every((v) => v.startsWith("GET /api/lido-lend/rail/<address> · ")),
      lido[0],
    );
    assert.ok(
      morpho.every((v) => v.startsWith("GET /api/morpho/rail/<address> · ")),
      morpho[0],
    );
  });
});

test("the activation mark reads a passed unlock time against the injected clock", () => {
  const b = fixtureRail(A.borrower);
  const j = {
    ...b,
    settings: {
      ...b.settings,
      activation: b.settings.activation.map((y) => ({
        ...y,
        active: false,
        state: "activating",
        held_by: null,
        activating_raw: "5",
        unlock_at: "2026-12-05T08:49:00.000Z",
      })),
    },
  };
  const a = morphoRailAnswer(j);
  const mark = (now) =>
    morphoSlotMarks(a, { groups: morphoRailGroups(a), positionHref: (x) => x, vaultHref: (x) => x, now }).find((m) =>
      m.id.startsWith("activation:"),
    ).stateLine;
  const t = Date.parse("2026-12-05T08:49:00.000Z") / 1000;
  assert.equal(mark(t + 60), "Activating, its unlock time passed at 5 Dec 2026, 08:49 UTC");
  assert.equal(mark(t - 60), "Activating, can activate from 5 Dec 2026, 08:49 UTC");
  assert.equal(mark(undefined), "Activating, can activate from 5 Dec 2026, 08:49 UTC");
});
