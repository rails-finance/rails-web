// A group's opened card, its header and its members' own amounts state one
// sum, on every family whose sheet a group reads and whose histories are saved
// (scripts/verify/fixtures). The histories are taken five transactions at a
// time where the server groups mixed events, and by runs of one kind where it
// does not. The vaults, with no saved history, are in vault-group-units.test.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { differenceValue } from "../../lib/utils/format.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { families, made, fxCards, fxBetween, fxExport } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/group-sums.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  ),
);

/** The groups each family's saved histories make, those that hold an asset
 *  moved both ways, those a header was compared on, the interest lines
 *  compared, and the sides in one asset walked from before the group to after. */
const GROUPS = {
  maple: [194, 107, 36, 130, 0],
  makerdao: [17, 8, 2, 16, 17],
  compoundV3: [19, 15, 0, 17, 1],
  compoundV2: [14, 13, 0, 15, 0],
  moonwell: [110, 56, 0, 56, 0],
  dolomite: [56, 35, 0, 45, 0],
  llamalend: [4, 0, 1, 0, 0],
  fluid: [24, 0, 24, 48, 48],
  fx: [60, 0, 60, 0, 120],
  alchemix: [51, 0, 0, 51, 51],
  morpho: [4, 2, 0, 0, 0],
  aaveV3: [51, 10, 0, 0, 0],
  sparkLend: [14, 5, 0, 0, 0],
};
/** The sums whose receipt the header and the card both hold. */
const RECEIPTS = { maple: 67, makerdao: 4, llamalend: 1, fluid: 48 };
/** These read their members' balances (`GroupLane`), and state an asset moved
 *  both ways as its net under both words ("Borrow + repay"). */
const NET = new Set(["morpho", "aaveV3", "sparkLend"]);
/** f(x) and MakerDAO draw no row for debt under half a cent. */
const DUST = { fx: 0.005, makerdao: 0.005 };

const num = (text) => (text.includes("<") ? 0 : Number(text.replace("−", "-").replace(/[+,]/g, "")));
const half = (text) => 0.5 * 10 ** -(/\.(\d+)/.exec(text)?.[1].length ?? 0);
/** Amounts in, out and in all, by side and asset, with the rounding of the texts. */
const sums = (rows) => {
  const by = new Map();
  for (const { side, symbol, amount, text } of rows) {
    const v = text == null ? amount : num(text);
    const at = by.get(`${side} ${symbol}`) ?? { up: 0, down: 0, all: 0, slack: 1e-5 };
    at[v > 0 ? "up" : "down"] += v;
    at.all += v;
    if (text != null) at.slack += half(text);
    by.set(`${side} ${symbol}`, at);
  }
  return by;
};
const NONE = { up: 0, down: 0, all: 0, slack: 0 };

for (const [family, [count, mixed, headed, accruals, walked]] of Object.entries(GROUPS))
  test(`${family}: a group's card, its header and its members agree`, () => {
    const groups = families[family];
    assert.equal(groups.length, count);
    let both = 0;
    let headers = 0;
    let interest = 0;
    let walks = 0;
    let short = 0;
    let receipts = 0;
    for (const g of groups) {
      const own = sums(g.moves);
      if ([...own.values()].some((x) => x.up && x.down)) both++;
      const dust = (DUST[family] ?? 0) * g.moves.length;
      assert.ok(g.card, "every group shows a summed card");
      const card = sums(g.card);
      for (const k of new Set([...own.keys(), ...card.keys()])) {
        const [a, b] = [card.get(k) ?? NONE, own.get(k) ?? NONE];
        for (const part of NET.has(family) ? ["all"] : ["all", "up", "down"])
          assert.ok(Math.abs(a[part] - b[part]) <= a.slack + 1e-5 + dust, `${k} ${part}: ${a[part]}, own ${b[part]}`);
      }
      // The interest between the members: theirs summed, unless in several assets.
      const accrued = Map.groupBy(g.accrued, (r) => `${r.side} ${r.symbol}`);
      for (const { side, symbol, text, value } of g.summed) {
        const theirs = accrued.get(`${side} ${symbol}`);
        const sum = theirs.reduce((a, r) => a + num(r.value ?? r.text), 0);
        assert.ok(Math.abs(num(text) - sum) <= half(text) + 1e-6, `${symbol} interest: ${text}, theirs ${sum}`);
        if (theirs.every((r) => r.value != null))
          assert.ok(Math.abs(num(value) - sum) <= 1e-9 * Math.max(1, Math.abs(sum)), `${value}, theirs ${sum}`);
        interest++;
      }
      for (const texts of g.walk) {
        const after = num(texts.at(-1));
        const walked = texts.slice(0, -1).reduce((a, t) => a + num(t), 0);
        const slack = texts.reduce((a, t) => a + half(t), 1e-5) + dust;
        if (Math.abs(walked - after) > slack) short++;
        walks++;
      }
      if (!g.header) continue;
      headers++;
      for (const { symbol, value, receipt } of g.header) {
        const sides = [...card].filter(([k]) => k.endsWith(` ${symbol}`)).map(([, x]) => x);
        const near = sides.some((x) => Math.abs(Math.abs(x.all) - value) <= x.slack + dust);
        assert.ok(near || value <= dust, `${symbol}: the header's ${value}, the card's ${sides.map((x) => x.all)}`);
        // One row in the asset: its receipt and the header's are the same.
        const rows = g.card.filter((r) => r.symbol === symbol);
        if (receipt == null || value <= dust || rows.length !== 1 || rows[0].value == null) continue;
        assert.equal(receipt, rows[0].value.replace(/^[−-]/, ""), `${symbol}: the header's receipt, the card's`);
        receipts++;
      }
    }
    assert.equal(receipts, RECEIPTS[family] ?? 0, "receipts compared");
    assert.equal(short, 0, "a side's rows lead from before the group to after it");
    assert.deepEqual([both, headers, interest, walks], [mixed, headed, accruals, walked]);
  });

/** How many times two or more members of one kind moved one asset in one
 *  transaction. Each member's sheet states the transaction's whole move, so a
 *  group counts it once. */
const PAIRED = { compoundV2: 0, compoundV2InTwo: 65, moonwell: 20, dolomite: 1 };
for (const [family, pairs] of Object.entries(PAIRED))
  test(`${family}: a group's card adds up to what its members' logs moved, two in one transaction included`, () => {
    let paired = 0;
    for (const g of families[family]) {
      paired += g.paired;
      const net = g.logged.some((m) => m.side === "net");
      // A net is what is held less what is owed.
      const owed = (r) => (r.text.startsWith("\u2212") ? r.text.slice(1) : `\u2212${r.text}`);
      const card = sums(
        net ? g.card.map((r) => ({ ...r, side: "net", text: r.side === "debt" ? owed(r) : r.text })) : g.card,
      );
      const logs = sums(g.logged);
      for (const k of new Set([...logs.keys(), ...card.keys()])) {
        const [a, b] = [card.get(k) ?? NONE, logs.get(k) ?? NONE];
        assert.ok(Math.abs(a.all - b.all) <= a.slack + 1e-5, `${k}: ${a.all}, logged ${b.all}`);
      }
    }
    assert.equal(paired, pairs);
  });

for (const [family, dust] of [
  ["alchemix", 0],
  ["fx", 0.005],
])
  test(`${family}: two of a position's own events of one kind in one block add up to their logs`, () => {
    const built = made.inTwo[family];
    assert.ok(built.length > 5, `${built.length} saved events, each as two`);
    for (const { logged, card, unread } of built) {
      const [stated, logs] = [sums(card), sums(logged)];
      for (const [k, b] of logs) {
        const a = stated.get(k) ?? NONE;
        assert.ok(Math.abs(a.all - b.all) <= a.slack + 1e-5 + dust, `${k}: ${a.all}, logged ${b.all}`);
      }
      // With no read of the block, f(x) sums nothing: a row knows its own event's debt.
      assert.ok(unread == null, "no summed card where the block was not read");
    }
  });

/** The families whose saved sheets draw dollars, some at a made-up $1. */
const PRICED = ["makerdao", "compoundV3", "compoundV2", "moonwell", "dolomite", "llamalend", "fx", "alchemix"];
for (const family of [...PRICED, "aaveV3", "sparkLend"])
  test(`${family}: every dollar figure's receipt opens on a sentence`, () => {
    const { said, without } = made.dollars[family];
    assert.ok(said > 20, `${said} read`);
    assert.deepEqual(without, []);
  });

test("every saved dollar figure under a cent reads < $0.01, on the sheet and in its copy, and $0.00 is zero alone", () => {
  const all = Object.values(made.dollars);
  const tiny = all.reduce((n, d) => n + d.tiny, 0);
  assert.ok(tiny > 150, `${tiny} under a cent`);
  assert.deepEqual(
    all.flatMap((d) => d.misread),
    [],
  );
  assert.deepEqual(
    all.flatMap((d) => d.uncopied),
    [],
  );
});

test("f(x): every card's last event and what the pool moved since lead to the balance before it", () => {
  assert.ok(fxCards.length > 400, `${fxCards.length} sides read`);
  for (const { position, block, side, carry, before } of fxCards) {
    const texts = carry.filter(([key]) => key !== "market").map((r) => r[2]);
    const sum = texts.reduce((a, t) => a + num(t), 0);
    const slack = [...texts, before].reduce((a, t) => a + half(t), side === "debt" ? 0.005 : 1e-5);
    assert.ok(Math.abs(sum - num(before)) <= slack, `${position} at ${block}, ${side}: ${texts} to ${before}`);
  }
});

test("f(x): a rebalance reads the event just before it, and names bad debt only where the replay books it", () => {
  const [coll, debt] = fxBetween.read;
  assert.deepEqual(
    coll.map((r) => r[0]),
    ["last", "market"],
  );
  assert.equal(num(coll[0][2]).toFixed(3), "1.305");
  assert.deepEqual(
    debt.map((r) => r[1]),
    ["Last event", "Others' bad debt added"],
  );
  assert.equal(num(debt[1][2]).toFixed(2), "2.02");
  assert.equal(fxBetween.unnamed[1][1][1], "Debt added by the pool");
});

test("f(x): an event before with no reading is said, and no older one stands in", () => {
  for (const lines of [fxBetween.unread, fxBetween.cut])
    for (const side of lines) assert.deepEqual([...new Set(side.flatMap((r) => r.slice(2)))], ["—"]);
  assert.equal(fxBetween.reading, null);
});

test("f(x): the copied Markdown and the plain cells state the debt move the card does", () => {
  let moves = 0;
  let unlisted = 0;
  let cells = 0;
  for (const { position, block, first, card, exported, cells: drawn } of fxExport) {
    const at = `${position} at ${block}`;
    if (exported == null) unlisted++;
    else if (!first) assert.equal(exported, "included above", at);
    else if (card) {
      moves++;
      assert.ok(
        Math.abs(num(exported.split(" ")[0]) - num(card.text)) <= half(card.text) + 0.005,
        `${at}: ${exported}`,
      );
      assert.equal(/\((.*)\)/.exec(exported)?.[1] ?? "Moved by the pool since last event", card.label, at);
    } else assert.ok(["0", ""].includes(exported), `${at}: ${exported}`);
    if (!drawn) continue;
    const line = drawn.filter((t) => /pool since last event|bad debt added|added by the pool/.test(t));
    assert.equal(line.length, card ? 1 : 0, `${at}: ${drawn}`);
    if (card) assert.ok(line[0].startsWith(`${card.label}: `), `${at}: ${line}`);
    cells++;
  }
  assert.ok(moves > 0 && cells > 100, `${moves} moves, ${cells} cards of cells`);
  // The export lists a position's latest 50 rows.
  assert.equal(fxExport.length - unlisted, 292);
});

test("f(x): the Markdown and the cells say where the event before was not read", () => {
  assert.ok(fxBetween.exportUnread.some(([, t]) => t === "—"));
  assert.ok(fxBetween.exportNone.every((t) => t == null || t === "—" || t === "" || t === "included above"));
  assert.deepEqual(fxBetween.exportOpened, ["", "+2 (Debt added by the pool)"]);
  assert.ok(fxBetween.cellsUnread.length > 0);
  for (const lines of fxBetween.cellsUnread)
    assert.ok(lines.includes("Moved by the pool since last event: —"), `${lines}`);
});

test("f(x): a card waits only for a block the page reads, and a reopened loan for none", () => {
  const [, second, third] = fxBetween.alone;
  assert.equal(second[0][0][0], "last");
  for (const side of third)
    assert.deepEqual(side, [
      ["last", "Last event", "—"],
      ["moved", "Moved by the pool since last event", "—"],
    ]);
  assert.deepEqual(fxBetween.reopened, [0, 0]);
});

test("f(x): a block two rebalances share counts once", () => {
  const shared = families.fx.filter((g) => g.blocks < g.txs);
  assert.equal(shared.length, 38);
});

test("Alchemix: two redemptions in one block count once, on one line that names both", () => {
  assert.deepEqual(made.oneBlock.lines[0].at(-1), "Redemptions −15");
  assert.deepEqual(made.oneBlock.lines[1].at(-1), "Redemptions −15");
  assert.deepEqual(
    made.oneBlock.members.map((m) => m.replace(/ .* /, " ")),
    ["#1–#2 −10", "#3 −5"],
  );
});

test("Alchemix: two deposits in a position's first block both count", () => {
  assert.deepEqual(made.firstBlock[0], ["Deposits 42"]);
});

test("a sheet that is its whole block's names the block, on its lines, tips and receipts", () => {
  const names = ["After this block", "Not changed in this block"];
  const { alchemix, alone, firstBlock } = made.blockWords;
  for (const [of, before] of [
    [alchemix, "Before this block"],
    [firstBlock, null],
    [made.aave.blockWords, null],
  ]) {
    assert.deepEqual(of.sides, [
      [before, ...names],
      [before, ...names],
    ]);
    assert.equal(of.levels, "block");
  }
  assert.deepEqual([...alchemix.event, ...made.aave.blockWords.event], []);
  // A sentence written for the block's end stands where a swap would say "once this block was done".
  assert.ok(alchemix.block.includes("The debt on the position at the end of this block."));
  for (const x of [alchemix, firstBlock, made.aave.blockWords])
    assert.deepEqual(
      x.block.filter((t) => /once this block/.test(t)),
      [],
    );
  // The deposit's row is its own log's, and says so.
  assert.deepEqual(
    firstBlock.event.filter((t) => !/ log/.test(t)),
    [],
  );
  assert.ok(firstBlock.event.length > 0);
  // An event alone in its block keeps its words.
  assert.deepEqual(alone.sides, [
    ["Before this event", null, null],
    ["Before this event", null, null],
  ]);
  assert.equal(alone.levels, null);
  assert.ok(alone.event.includes("The debt on the position once this event was done."));
});

test("each note a whole block's sheet can hold about the time after an event has its sentence for the block", async () => {
  const { FX_EVENT_NOTES } = await import("../../lib/fx/receipt-notes.ts");
  const { ALCHEMIX_EVENT_NOTES } = await import("../../lib/alchemix/receipt-notes.ts");
  const { balanceNote } = await import("../../lib/shared/event-notes.ts");
  const notes = [FX_EVENT_NOTES, ALCHEMIX_EVENT_NOTES].flatMap((n) => Object.values(n));
  for (const side of ["supply", "debt"]) notes.push(balanceNote(side, "after", "transaction"));
  const done = notes.filter((n) => /once this (event|transaction)/.test(n.says));
  assert.ok(done.length >= 9);
  for (const n of done) assert.match(n.ofBlock ?? "", /at the end of this block/, n.says);
});

test("Aave V3: a read of a block with other transactions keeps its net", () => {
  assert.deepEqual(made.aave.ofBlock, [["Supply 20"], []]);
});

test("Aave V3 and SparkLend: a reserve is matched to its moves by address", () => {
  assert.deepEqual(
    made.aave.nameless[0].map((l) => l.replace(/ · \S+/, "")),
    ["Supply +100", "Withdraw −80"],
  );
  assert.deepEqual(made.aave.namesakes[0], ["Supply · USDC +100", "Withdraw · USDC −80", "Supply · USDC 7"]);
});

test("Aave V3 and SparkLend: the event's line has its row's receipt and exact figure", () => {
  const [mine, other] = made.aave.receipts;
  assert.deepEqual(mine, ["+100.000001", "The log."]);
  assert.equal(other[0], null);
});

test("Aave V3 and SparkLend: a reserve supplied and withdrawn in one transaction has a line for each", () => {
  const { supply, withdrawal, netNothing, passedThrough, grouped } = made.aave;
  for (const s of [supply, withdrawal, grouped]) assert.deepEqual(s, [["Supply +100", "Withdraw −80"], []]);
  for (const s of [netNothing, passedThrough]) assert.deepEqual(s, [["Supply +100", "Withdraw −100"], []]);
});

test("Aave V3 and SparkLend: one move keeps its row, with the page's flow lines or without", () => {
  assert.deepEqual(made.aave.oneWay, [["Supply 100"], []]);
  assert.deepEqual(made.aave.noFlows, [["Supply 100"], []]);
});

const { sums: of } = made;
const rowOf = (g, key = "group-WETH") => g.rows.find(([k]) => k === key)?.slice(1, 3);

test("amounts under the smallest printed are summed at their exact values", () => {
  assert.deepEqual(rowOf(of.adds), ["0.0000015", "0.0000015"]);
  assert.deepEqual(rowOf(of.exponent), ["0.0000012", "0.0000012"]);
  assert.deepEqual(rowOf(of.takenOut), ["−0.0000015", "−0.0000015"]);
  assert.deepEqual(rowOf(of.interest, "group-interest"), ["0.001", "0.0010004002"]);
  assert.deepEqual(rowOf(of.interest), ["−3.75", "−3.75"]);
});

test("a group's totals before and after leave no asset out: they are dashes", () => {
  assert.deepEqual(made.without, [
    ["—", null],
    ["—", null],
  ]);
});

test("a closed cell's total names the asset it leaves out, before and after", () => {
  assert.deepEqual(made.partial, {
    note: "The total leaves out 5 FEI: the oracle gave no FEI price near this event.",
    before: "|$100|without FEI||",
    after: "|$300|without FEI||",
  });
  assert.equal(made.partialMoved, null);
  assert.deepEqual(made.partialStill, ["after"]);
});

test("the Collateral side lists each asset its total leaves out, with its balance and a dash, and no other", () => {
  for (const [family, sheets] of Object.entries(made.leftOut)) {
    for (const s of sheets)
      assert.deepEqual(
        s.rows,
        s.out.map((sym) => [sym, sym, true, "—"]),
        family,
      );
    assert.ok(
      sheets.some((s) => s.out.length > 0),
      `${family}: a total that leaves one out`,
    );
  }
  assert.deepEqual(Object.keys(made.leftOut).sort(), ["compoundV2", "compoundV3", "dolomite", "moonwell"]);
});

test("a sum with an approximate member is approximate, at the places that member holds", () => {
  assert.deepEqual(of.approximate.rows[0], ["group-interest", "0.001", "0.0010005002", true]);
  assert.deepEqual(of.approximate.rows[1], ["group-WETH", "3.00", "3", false]);
});

test("a member that gives only its move is approximate: a move is a double", () => {
  assert.deepEqual(of.moves.rows[0], ["group-WETH", "0.43", "0.433333333333333", true]);
  assert.equal(made.header, of.moves.rows[0][2], "the header cuts the same sum alike");
});

test("a member with no amount is passed over", () => {
  assert.deepEqual(of.noAmount.rows[0].slice(1, 3), ["1.00", "1"]);
  assert.deepEqual(of.noAmountFirst.rows[0].slice(1, 3), ["1.00", "1"]);
});

test("a sum under the smallest amount printed reads as under it, and its receipt states it", () => {
  assert.deepEqual(rowOf(of.under), ["<0.000001", "0.000000000000000003"]);
});

test("a sum that its members' places would print as 0 states its size; an exact 0 reads 0", () => {
  assert.equal(rowOf(of.leaves)[0], "0.0004");
  assert.equal(rowOf(of.nothing)[0], "0.00");
});

test("the members' lines keep their printed amounts", () => {
  assert.deepEqual(of.adds.members, [
    ["<0.000001", "0.0000008"],
    ["<0.000001", "0.0000007"],
  ]);
});

test("a sum keeps every digit its members state", () => {
  assert.deepEqual(rowOf(of.digits), ["9,007,199.755", "9,007,199.754740993000000002"]);
});

test("a member with no exact value adds its printed amount, and the receipt claims no exact sum", () => {
  assert.deepEqual(rowOf(of.printed), ["3.75", null]);
});

test("a member under 0.01 lends the sum three places, or what gives it three digits; a sum under 0.01 keeps its digits", () => {
  assert.equal(rowOf(of.smallMember)[0], "55,372,232.503");
  assert.equal(rowOf(of.tinyMember)[0], "1.500");
  assert.equal(rowOf(of.smallMembers)[0], "0.0120");
  assert.equal(rowOf(of.threeDigits)[0], "0.0123");
  assert.equal(rowOf(of.smallSum)[0], "0.00427");
});

test("a sum its members' places would print as 0 keeps its size and its sign", () => {
  assert.equal(rowOf(of.negative)[0], "−0.0123");
});

test("an unknown amount leaves its group with no summed card", () => {
  assert.equal(of.unknown, null);
  assert.equal(of.unknownInterest, null);
  assert.equal(of.floorAlone, null);
});

test("a difference of two balances states the places their size holds", () => {
  assert.equal(differenceValue(123456.1234567891 - 123456, 123456).value, "0.123456789");
  assert.equal(differenceValue(0.3 - 0.1, 0.3).value, "0.2");
  assert.equal(differenceValue(-0.00000012345, 5).value, "-0.00000012345");
});

/** What a row says: its key and its figure. */
const said = (row) => row && [row[0], row[1]];

test("Alchemix: after a transfer with no reading, debt and collateral hold and the yield is not stated", () => {
  const { transfer, next } = made.alchemix;
  const [coll, debt] = transfer.sides;
  assert.deepEqual(coll.carry.map(said), [
    ["last", "39.0594"],
    ["yield", "—"],
  ]);
  assert.deepEqual(debt.carry.map(said), [["last", "19.4487"]]);
  assert.deepEqual(debt.rows.map(said), [["event", "13"]]);
  // The last event is the transfer, and the receipt says why the figure holds there.
  assert.match(debt.carry[0][3], /reading at block 24892544, the one in force at block 24903259/);
  assert.equal(transfer.ltvChange, null, "the LTV before needs a share price at the transfer");
  assert.deepEqual(next.sides[0].carry.map(said), [
    ["last", "39.0594"],
    ["yield", "0.00446"],
  ]);
  assert.equal(made.alchemix.group, null, "a group with an unstated yield has no summed card");
});

test("Alchemix: an event with no reading that may have moved the position leaves the next card's figures unstated", () => {
  for (const [name, block] of [
    ["unread", 24903259],
    ["unnamed", 24903259],
    ["transferAfterUnread", 24892544],
  ]) {
    const [coll, debt] = made.alchemix[name].sides;
    assert.deepEqual(
      coll.carry.map(said),
      [
        ["last", "—"],
        ["yield", "—"],
      ],
      name,
    );
    assert.deepEqual(debt.carry.map(said), [["last", "—"]], name);
    for (const r of [...coll.carry, ...debt.carry]) assert.match(r[3], new RegExp(`block ${block}\\.$`), name);
    // The log states what the event minted.
    assert.deepEqual(debt.rows.map(said), [["event-0", "13"]], name);
  }
});

test("Aave V4: a card compares with the event just before, or states no figure", () => {
  const { read, unread } = made.aaveV4;
  assert.deepEqual(
    unread.map((c) => c.previous),
    [null, "1", "2"],
  );
  assert.deepEqual(read[2].carry, [
    [
      ["last", "$1,510"],
      ["interest", "$10"],
    ],
    [
      ["last", "$404"],
      ["interest", "$6.00"],
    ],
  ]);
  const between = [
    ["interest", "—"],
    ["market", "—"],
  ];
  assert.deepEqual(unread[2].carry, [
    [["last", "—"], ...between],
    [["last", "—"], ...between],
  ]);
  assert.deepEqual(unread[2].before, ["$1,520", "$410"], "this event's snapshot still states the balance before it");
  assert.equal(unread[2].ltvChange, null);
  // The event with no snapshot has its predecessor's figures and none past them.
  assert.deepEqual(unread[1].carry, [
    [["last", "$1,000"], ...between],
    [["last", "$400"], ...between],
  ]);
  assert.deepEqual(unread[1].total, ["Not read on this page", "Not read on this page"]);
});

test("a group's side lists an asset once where a row that did not move it gives no address", () => {
  assert.deepEqual(
    made.lanesNoAddress.map(({ before, after, icons }) => [before, after, icons]),
    [
      ["7", "8", ["wstETH"]],
      ["100", "150", ["USDC"]],
    ],
  );
});
