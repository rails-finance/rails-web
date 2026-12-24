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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { families, made } = JSON.parse(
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
 *  moved both ways, and those a header was compared on. */
const GROUPS = {
  maple: [194, 107, 36],
  makerdao: [17, 8, 2],
  compoundV3: [19, 15, 0],
  compoundV2: [14, 13, 0],
  moonwell: [110, 56, 0],
  dolomite: [56, 35, 0],
  llamalend: [4, 0, 1],
  fluid: [24, 0, 24],
  fx: [60, 0, 60],
  alchemix: [51, 0, 0],
  morpho: [4, 2, 0],
  aaveV3: [51, 10, 0],
  sparkLend: [14, 5, 0],
};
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

for (const [family, [count, mixed, headed]] of Object.entries(GROUPS))
  test(`${family}: a group's card, its header and its members agree`, () => {
    const groups = families[family];
    assert.equal(groups.length, count);
    let both = 0;
    let headers = 0;
    for (const g of groups) {
      const own = sums(g.moves);
      if ([...own.values()].some((x) => x.up && x.down)) both++;
      const dust = (DUST[family] ?? 0) * g.moves.length;
      if (g.card == null) assert.ok(g.floor, "a group with no card holds a row under the smallest amount printed");
      const card = g.card == null ? own : sums(g.card);
      for (const k of new Set([...own.keys(), ...card.keys()])) {
        const [a, b] = [card.get(k) ?? NONE, own.get(k) ?? NONE];
        for (const part of NET.has(family) ? ["all"] : ["all", "up", "down"])
          assert.ok(Math.abs(a[part] - b[part]) <= a.slack + 1e-5 + dust, `${k} ${part}: ${a[part]}, own ${b[part]}`);
      }
      if (!g.header) continue;
      headers++;
      for (const { symbol, value } of g.header) {
        const sides = [...card].filter(([k]) => k.endsWith(` ${symbol}`)).map(([, x]) => x);
        const near = sides.some((x) => Math.abs(Math.abs(x.all) - value) <= x.slack + dust);
        assert.ok(near || value <= dust, `${symbol}: the header's ${value}, the card's ${sides.map((x) => x.all)}`);
      }
    }
    assert.deepEqual([both, headers], [mixed, headed]);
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

test("Aave V3 and SparkLend: a reserve supplied and withdrawn in one transaction has a line for each", () => {
  const { supply, withdrawal, netNothing, passedThrough, grouped } = made.aave;
  for (const s of [supply, withdrawal, grouped]) assert.deepEqual(s, [["Supply +100", "Withdraw −80"], []]);
  for (const s of [netNothing, passedThrough]) assert.deepEqual(s, [["Supply +100", "Withdraw −100"], []]);
});

test("Aave V3 and SparkLend: one move keeps its row, with the page's flow lines or without", () => {
  assert.deepEqual(made.aave.oneWay, [["Supply 100"], []]);
  assert.deepEqual(made.aave.noFlows, [["Supply 100"], []]);
});
