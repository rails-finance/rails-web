// A liquidation's fee on Aave V3 and SparkLend (ui-jobs 1326): every read of the
// index's timeline asks with `fees=1`, and a group's name, the Type menu, the
// CSV and the copies count the fee as the answer files it. From an api that
// predates the parameter, each reads as it did before the web asked.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const savedOf = (f) => JSON.parse(readFileSync(path.join(REPO, `scripts/verify/fixtures/${f}-flow-legs.json`), "utf8"));
const FAMILIES = { "aave-v3": savedOf("aave-v3"), spark: savedOf("spark") };
const TREASURY = {
  "aave-v3": "0x464c71f6c2f760dda6093dcb91c24c39e5d6e18c",
  spark: "0xb137e7d16564c81ae2b0c8ee6b55de81dd46ece5",
};
const to = (r) => r.counterparty?.toLowerCase();

/** Five saved rows in a line: four transfers out, then a liquidation's fee, each
 *  in a block to itself but the fee, whose liquidation follows it. `plain` puts
 *  the liquidation in the next block, so the last is a transfer to the treasury. */
const laid = (family, { mark, plain = false }) => {
  const all = FAMILIES[family].cases.flatMap((c) => c.rows);
  const fee = all.find((r) => r.action === "transfer_out" && to(r) === TREASURY[family]);
  const liquidation = all.find((r) => r.action === "liquidation" && r.tx_hash === fee.tx_hash);
  const sent = all.find(
    (r) =>
      r.action === "transfer_out" &&
      to(r) &&
      to(r) !== TREASURY[family] &&
      !r.swap &&
      r.reserve !== null &&
      to(r) !== "0xbd7d6a9ad7865463de44b05f04559f65e3b11704",
  );
  const owner = fee.wallet;
  const rows = [sent, sent, sent, sent, fee, liquidation].map((r, i) => {
    const n = i === 5 && !plain ? 4 : i;
    const tx_hash = `0x${(n + 1).toString(16).padStart(64, "0")}`;
    const log_index = i === 5 ? 20 : 10;
    return {
      ...r,
      wallet: owner,
      tx_hash,
      log_index,
      block_number: String(20_400_000 + n * 100),
      block_timestamp: String(1_722_000_000 + n * 1200),
      event_key: `${r.action}:${tx_hash}:${log_index}`,
      // With no balance to follow, SparkLend's rows keep this order.
      supply_before: null,
      chain_supply_before: null,
      ...(mark && r === fee ? { liquidation_fee: !plain } : {}),
    };
  });
  const [n, k] = mark ? (plain ? [5, 0] : [4, 1]) : family === "spark" ? [4, 1] : [5, 0];
  const counts = [
    { key: "transfer_out", count: n },
    { key: "liquidation_fee", count: k },
  ].filter((c) => c.count);
  return { family, wallet: owner, rows, counts };
};
const CASES = ["aave-v3", "spark"].flatMap((family) =>
  [{ mark: true }, { mark: true, plain: true }, { mark: false }, { mark: false, plain: true }].map((o) => [
    `${family} ${JSON.stringify(o)}`,
    laid(family, o),
  ]),
);
const { asked, out } = JSON.parse(
  execFileSync(
    process.execPath,
    [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "scripts/test/liquidation-fee-reads.render.mjs"],
    {
      cwd: REPO,
      encoding: "utf8",
      // It takes about a second. Past a minute it fails with ETIMEDOUT.
      timeout: 60_000,
      input: JSON.stringify({
        cases: CASES.map(([, c]) => c),
        metas: Object.values(FAMILIES).flatMap((f) => Object.entries(f.tokens)),
      }),
    },
  ),
);
const read = Object.fromEntries(CASES.map(([name], i) => [name, out[i]]));
const of = (family, o) => read[`${family} ${JSON.stringify(o)}`];

test("every read of the timeline asks for the fees", () => {
  for (const family of ["aave-v3", "spark"]) {
    const at = `/api/${family}/timeline`;
    assert.deepEqual(
      asked.filter(([p]) => p.startsWith(at)),
      [at, at, `${at}/place`, `${at}/summary`, `${at}/folder`].map((p) => [p, "1"]),
    );
  }
});

/** What a group of five and its rows say with the last one a fee, and with it a transfer. */
const FEE = { name: "4 transfers and 1 liquidation fee", key: "liquidation_fee", label: "Liquidation protocol fee" };
const SENT = { name: "5 transfers", key: "transfer_out", label: "Transferred out" };
const says = (r, want) => {
  assert.equal(r.served, want.name);
  assert.deepEqual(
    r.groups.map((g) => g.name),
    [want.name],
  );
  assert.equal(
    r.groups[0].sums.some((s) => s.startsWith("Sent as liquidation fee")),
    want === FEE,
  );
  assert.equal(r.keys[4], want.key);
  assert.equal(r.exported[4], want.label);
  assert.deepEqual(r.exported.slice(0, 4), Array(4).fill("Transferred out"));
  assert.equal(r.menu.includes("Liquidation protocol fee"), want === FEE);
  assert.ok(r.sameFile, "a short history's CSV and a long one's are the same bytes");
};

test("a fee the index marks is counted and named as one, and a transfer to the treasury as sent", () => {
  for (const family of ["aave-v3", "spark"]) {
    says(of(family, { mark: true }), FEE);
    says(of(family, { mark: true, plain: true }), SENT);
  }
});

test("without the mark Aave V3 counts a fee as a transfer, and SparkLend every transfer to the treasury as a fee", () => {
  for (const o of [{ mark: false }, { mark: false, plain: true }]) {
    says(of("aave-v3", o), SENT);
    says(of("spark", o), FEE);
  }
});
