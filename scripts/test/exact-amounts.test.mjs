// An amount shown as exact comes from the log's integer (ui-jobs 1331): the
// Aave V3 and SparkLend builders' strings, and every family's Token Flows. A
// balance that opens reads 0 before, whatever unit the token's index maths
// leaves between after and change.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { formatUnitsExact, decimalSub } = await import("../../lib/utils/format.ts");
const { eventMoves } = await import("../../lib/shared/event-moves.ts");
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { amounts, opened, unit } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/exact-amounts.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

for (const family of ["aave-v3", "spark"])
  test(`${family}: each amount of the saved rows is its integer, digit for digit`, () => {
    const mine = amounts.filter((a) => a.family === family);
    assert.ok(mine.length > 100, `${mine.length} amounts`);
    assert.ok(
      mine.some((a) => a.text !== String(Number(a.text))),
      "none is past a double's digits",
    );
    for (const a of mine) assert.equal(a.text, formatUnitsExact(a.raw, a.places), `${a.id} ${a.what}`);
  });

test("a row that opens a balance draws 0 before it", () => {
  const chain = opened.filter((o) => o.basis === "chain");
  assert.ok(chain.length > 0, "no saved row opens a balance the chain valued");
  assert.deepEqual(
    chain.filter((o) => o.before !== "0"),
    [],
  );
  assert.deepEqual(unit, { derived: "0.000000000000000001", stated: "0", opening: "0" });
});

test("where 0 plus the change misses the balance after, the receipt says it is the token's rounding", () => {
  const plain = (s) => s.replace(/[,+]/g, "").replace("\u2212", "-");
  const off = (o) => decimalSub(plain(o.after), plain(o.change)) !== "0";
  const chain = opened.filter((o) => o.basis === "chain" && o.change);
  assert.ok(chain.some(off) && !chain.every(off));
  for (const o of chain)
    assert.equal(/which its rounding leaves\.$/.test(o.says), off(o), `${o.id} ${o.after} ${o.change}`);
});

/** Every saved event with flows, by family. */
const events = new Map();
const collect = (x) => {
  if (!x || typeof x !== "object") return;
  if (
    Array.isArray(x.flows) &&
    x.context?.protocol &&
    x.flows.every((f) => typeof f?.amount === "string" && typeof f.amountFormatted === "number")
  ) {
    const family = x.context.protocol;
    events.set(family, [...(events.get(family) ?? []), x]);
    return;
  }
  for (const v of Object.values(x)) collect(v);
};
for (const dir of ["scripts/fixtures", "scripts/verify/fixtures"])
  for (const f of readdirSync(path.join(REPO, dir), { recursive: true }))
    if (String(f).endsWith(".json")) collect(JSON.parse(readFileSync(path.join(REPO, dir, String(f)), "utf8")));

test("Token Flows: each family's amounts are the flows' integers, at the size and sign they had", () => {
  let flows = 0;
  for (const [family, rows] of events)
    for (const e of rows) {
      const moves = eventMoves(e);
      if (moves.length !== e.flows.length) continue;
      e.flows.forEach((f, i) => {
        const m = moves[i];
        // A liquidation's row can list its fields in place of its flows.
        if (f.decimalsUnread || m.symbol !== f.tokenSymbol || Number(m.amount) !== f.amountFormatted) {
          const near =
            Math.abs(Number(m.amount) - f.amountFormatted) <= 1e-12 * Math.max(1, Math.abs(f.amountFormatted));
          assert.ok(f.decimalsUnread || near || m.as, `${family} ${e.id}: ${m.amount} for ${f.amountFormatted}`);
          if (m.as) return;
        }
        flows++;
        assert.equal(m.amount, formatUnitsExact(f.amount, f.tokenDecimals), `${family} ${e.id}`);
        if (!m.as) assert.equal(m.sign, f.direction === "in" ? "+" : "-", `${family} ${e.id}`);
      });
    }
  assert.ok(events.size >= 18, `${events.size} families`);
  assert.ok(flows > 3000, `${flows} flows`);
});

test("no builder of the index's rows makes an amount string from a double", () => {
  const dir = path.join(REPO, "lib/sources/api");
  const bad = readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) =>
      readFileSync(path.join(dir, f), "utf8")
        .split("\n")
        .flatMap((l, i) => (/\bString\(\s*scale\w*\(|`\$\{scale\w*\(/.test(l) ? [`${f}:${i + 1} ${l.trim()}`] : [])),
    );
  assert.deepEqual(bad, [], "use formatUnitsExact(raw, decimals) (lib/utils/format.ts)");
});
