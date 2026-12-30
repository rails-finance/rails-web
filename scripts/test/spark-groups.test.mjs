// A SparkLend history read without the index's grouping draws the groups of
// transfers and liquidations the index serves (ui-jobs 1314): a withdrawal
// through the WETH gateway is no transfer, and a liquidation's fee is one. The
// expected groups are those of rails-server's `groupIntoRows` over the same
// rows, its owner's groups left out: this reading draws those events as single
// rows (the third saved history begins with six).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const saved = JSON.parse(readFileSync(path.join(REPO, "scripts/verify/fixtures/spark-flow-legs.json"), "utf8"));
const GATEWAY = "0xbd7d6a9ad7865463de44b05f04559f65e3b11704";
const TREASURY = "0xb137e7d16564c81ae2b0c8ee6b55de81dd46ece5";
const all = saved.cases.flatMap((c) => c.rows);
const sent = (to) => all.find((r) => r.action === "transfer_out" && to(r.counterparty));
const OUT = sent((to) => to !== GATEWAY && to !== TREASURY);
const IN = all.find((r) => r.action === "transfer_in");
const [ETH, FEE] = [sent((to) => to === GATEWAY), sent((to) => to === TREASURY)];

/** Saved rows in this order, each its own block and transaction. */
const laid = (order) => ({
  wallet: ETH.wallet,
  rows: order.map((r, i) => {
    const tx_hash = `0x${(i + 1).toString(16).padStart(64, "0")}`;
    const at = { block_number: String(20_400_000 + i * 100), block_timestamp: String(1_722_000_000 + i * 1200) };
    return { ...r, wallet: ETH.wallet, tx_hash, ...at, event_key: `${r.action}:${tx_hash}:${r.log_index}` };
  }),
});
const mixed = laid([OUT, IN, OUT, OUT, IN, OUT, ETH, OUT, IN, FEE, OUT, IN, OUT, ETH, ETH, ETH, ETH, ETH]);

const groups = JSON.parse(
  execFileSync(
    process.execPath,
    [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "scripts/test/spark-groups.render.mjs"],
    {
      cwd: REPO,
      encoding: "utf8",
      // It takes under a second. Past a minute it fails with ETIMEDOUT.
      timeout: 60_000,
      input: JSON.stringify({
        cases: [...saved.cases, mixed],
        metas: Object.entries(saved.tokens),
      }),
    },
  ),
);

const drawn = groups.map((c) => c.map(({ exported, ...g }) => g));

test("the saved histories' transfer groups are the index's", () => {
  const spans = drawn.slice(0, -1).map((c) => c.map((g) => [g.kind, g.from, g.to]));
  assert.deepEqual(spans, [[], [["transfer", 15, 20]], [], []]);
});

test("a gateway withdrawal ends a group of transfers, and five of them are no group", () => {
  assert.deepEqual(drawn.at(-1), [
    { kind: "transfer", name: "6 transfers", from: 0, to: 6, verbs: ["Received", "Sent"] },
    {
      kind: "transfer",
      name: "5 transfers and 1 liquidation fee",
      from: 7,
      to: 13,
      verbs: ["Received", "Sent", "Sent as liquidation fee"],
    },
  ]);
});

test("the CSV names a liquidation's fee apart from the transfers its group counts", () => {
  const { exported } = groups.at(-1).at(-1);
  const of = (label) => exported.filter((l) => l === label).length;
  assert.equal(of("Liquidation protocol fee"), 1);
  assert.equal(of("Transferred out") + of("Transferred in"), 5);
});
