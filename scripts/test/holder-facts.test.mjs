// The holder's name and kind come with the page (lib/shared/holder-facts.ts, rails-ops ui-jobs 1212): the page waits a
// short, bounded time for them, and what is late or failed is "not known". Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHAIN_LOOKUPS_PER_HOUR, lookupCeiling } from "../../lib/shared/chain-lookup-ceiling.ts";
import { foundHolding, readHolderFacts } from "../../lib/shared/holder-facts.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const A = `0x${"Ab".repeat(20)}`;
const KIND = { kind: "safe", version: "1.4.1", block: 1 };
const after = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const readers = (over = {}) => ({
  name: async () => "a.eth",
  kind: async () => KIND,
  storeKind: async () => {},
  ipor: () => null,
  ...over,
});

test("what has answered is stated without a wait", async () => {
  const read = readHolderFacts(A, 1, readers(), 5_000);
  const t = Date.now();
  assert.deepEqual(await read.settle(true), {
    address: A.toLowerCase(),
    chainId: 1,
    name: "a.eth",
    kind: KIND,
    ipor: null,
  });
  assert.ok(Date.now() - t < 1_000);
});

test("past the wait the page takes what it has, and a late answer does not change it", async () => {
  const read = readHolderFacts(A, 1, readers({ name: () => after(120, "late.eth") }), 20);
  const facts = await read.settle(true);
  assert.equal(facts.name, undefined);
  assert.equal(facts.kind, KIND);
  await read.finish();
  assert.equal(facts.name, undefined);
});

test("a failed read is not known; no name is null", async () => {
  const none = await readHolderFacts(A, 1, readers({ name: async () => null })).settle(true);
  assert.equal(none.name, null);
  const failed = readHolderFacts(
    A,
    1,
    readers({
      name: () => Promise.reject(new Error("down")),
      kind: async () => null,
      storeKind: () => assert.fail("stored a failed read"),
    }),
  );
  const facts = await failed.settle(true);
  assert.deepEqual([facts.name, facts.kind], [undefined, undefined]);
  await failed.finish();
});

test("the kind is stored once the position is found, late answers and late findings included", async () => {
  const stored = async (kind, end) => {
    let n = 0;
    const read = readHolderFacts(A, 1, readers({ kind, storeKind: async () => void n++ }), 10);
    await after(5);
    assert.equal(n, 0, "stored before the page said");
    await end(read);
    await read.finish();
    return n;
  };
  const now = async () => KIND;
  const late = () => after(40, KIND);
  assert.equal(await stored(now, (r) => r.settle(true)), 1);
  assert.equal(await stored(late, (r) => r.settle(true)), 1);
  assert.equal(await stored(now, (r) => r.settle(after(30, true))), 1);
  assert.equal(await stored(now, (r) => r.settle(after(30, false))), 0);
  assert.equal(await stored(now, (r) => r.settle(false)), 0);
  // A 404 never settles.
  assert.equal(await stored(now, () => {}), 0);
});

test("a promise of `found` does not hold the page", async () => {
  const t = Date.now();
  assert.equal((await readHolderFacts(A, 1, readers()).settle(after(400, true))).kind, KIND);
  assert.ok(Date.now() - t < 200);
});

test("a vault holding is found by its shares, or by any event of one withdrawn whole", async () => {
  const history = (allEvents) => async () => ({ allEvents });
  assert.equal(
    foundHolding("5", () => assert.fail("history asked")),
    true,
  );
  assert.equal(await foundHolding("0", history([{}])), true);
  assert.equal(await foundHolding("0", history([])), false);
  assert.equal(await foundHolding("0", async () => null), false);
  assert.equal(await foundHolding(null, () => Promise.reject(new Error("down"))), false);
});

test("a holder the page's read names starts the reads when it is known, and the wait counts from there", async () => {
  let asked = 0;
  const slow = readers({ name: () => (asked++, after(30, "a.eth")) });
  const read = readHolderFacts(() => after(60, A), 1, slow, 45);
  assert.equal(asked, 0);
  assert.equal((await read.settle(true)).name, "a.eth");
  for (const owner of [null, undefined, "12", () => null, () => Promise.reject(new Error("down"))]) {
    const none = readHolderFacts(owner, 1, readers());
    assert.equal(await none.settle(true), null);
    await none.finish();
  }
});

test("the ceiling: the limit, then no more and one log line, until the hour is over", () => {
  let now = 0;
  const lines = [];
  const may = lookupCeiling(
    2,
    (l) => lines.push(l),
    () => now,
  );
  assert.deepEqual([may(), may(), may(), may()], [true, true, false, false]);
  assert.equal(lines.length, 1);
  now = 3_599_999;
  assert.equal(may(), false);
  now = 3_600_000;
  assert.deepEqual([may(), may(), may()], [true, true, false]);
  assert.equal(lines.length, 2);
  assert.equal(CHAIN_LOOKUPS_PER_HOUR, 500);
});

// The pages that list a wallet's positions, or a vault: no position's heading.
const NOT_POSITIONS = [
  "balancer-v3/[wallet]",
  "uniswap-v3/[wallet]",
  "uniswap-v4/[wallet]",
  "pendle/[wallet]",
  "morpho/vaults/[vault]",
  "yearn/vaults/[vault]",
];

test("every Ethereum position page hands its holder's facts to the heading", () => {
  const read = (f) => readFileSync(path.join(REPO, f), "utf8");
  const routes = [
    ...read("scripts/test/position-reads-failed.test.mjs")
      .split("// The pages of one market")[0]
      .matchAll(/^ {2}\["([^"]+)", \{/gm),
  ].map((m) => m[1]);
  assert.ok(routes.length > 40);
  for (const route of new Set(routes)) {
    if (NOT_POSITIONS.includes(route)) continue;
    const page = read(`app/(app)/ethereum/${route}/page.tsx`);
    const parts = [...page.matchAll(/from "@\/((?:components|lib)\/[^"]+)"/g)].flatMap((m) => {
      try {
        return [read(`${m[1]}.tsx`)];
      } catch {
        return [];
      }
    });
    assert.ok(
      [page, ...parts].some((s) => /startHolderFacts\(/.test(s) && /<HolderFactsGate\s+read=/.test(s)),
      `${route} does not hand over its holder's facts`,
    );
  }
});

test("every Polaris position page does too", () => {
  for (const page of ["cdp", "deposit", "loan", "peth"]) {
    const src = readFileSync(path.join(REPO, `components/protocol/polaris/pages/${page}.tsx`), "utf8");
    assert.ok(/startHolderFacts\(/.test(src) && /<HolderFactsGate\s+read=/.test(src), page);
  }
});

test("a page decides on its sample before the reads start, never at the gate", () => {
  const files = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(path.join(REPO, dir), { recursive: true })
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => path.join(dir, f)),
  );
  const gates = files.flatMap((f) =>
    [...readFileSync(path.join(REPO, f), "utf8").matchAll(/<HolderFactsGate\s+read=\{([^}]*)\}/g)].map((m) => [
      f,
      m[1],
    ]),
  );
  assert.ok(gates.length > 30);
  assert.deepEqual(
    gates.filter(([, read]) => /\?/.test(read)),
    [],
    "reads that have started run on after the gate is given null",
  );
});
