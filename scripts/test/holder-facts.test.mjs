// The holder's name and kind come with the page (lib/shared/holder-facts.ts, rails-ops ui-jobs 1212): the page waits a
// short, bounded time for them, and what is late or failed is "not known". Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHAIN_LOOKUPS_PER_HOUR, lookupCeiling } from "../../lib/shared/chain-lookup-ceiling.ts";
import { readHolderFacts } from "../../lib/shared/holder-facts.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const A = `0x${"Ab".repeat(20)}`;
const KIND = { kind: "safe", version: "1.4.1", block: 1 };
const after = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const never = async () => assert.fail("the chain was asked");
const readers = (held = {}, chain = {}) => ({
  held: { name: async () => "a.eth", kind: async () => KIND, ...held },
  chain: { name: never, kind: never, ...chain },
  ipor: () => null,
});
const nothing = { name: async () => undefined, kind: async () => undefined };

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

test("a failed read is not known; no name is null, and asks the chain nothing", async () => {
  const none = await readHolderFacts(A, 1, readers({ name: async () => null })).settle(true);
  assert.equal(none.name, null);
  const down = () => Promise.reject(new Error("down"));
  const failed = readHolderFacts(A, 1, readers({ name: down, kind: down }, { name: down, kind: async () => null }));
  const facts = await failed.settle(true);
  assert.deepEqual([facts.name, facts.kind], [undefined, undefined]);
  await failed.finish();
});

test("the chain is asked for what is not held, once the page has found its position", async () => {
  const asked = [];
  const chain = {
    name: async () => (asked.push("name"), "chain.eth"),
    kind: async () => (asked.push("kind"), KIND),
  };
  const read = readHolderFacts(A, 1, readers(nothing, chain));
  await after(20);
  assert.deepEqual(asked, []);
  const facts = await read.settle(true);
  assert.deepEqual([facts.name, facts.kind, asked.length], ["chain.eth", KIND, 2]);
});

test("a page with no position asks the chain nothing: one that says so, and one that ended first", async () => {
  const said = readHolderFacts(A, 1, readers(nothing));
  const facts = await said.settle(false);
  assert.deepEqual([facts.name, facts.kind], [undefined, undefined]);
  await said.finish();
  // A 404 never settles; what it started still ends.
  await readHolderFacts(A, 1, readers(nothing)).finish();
});

test("a holder the page's read names starts the reads when it is known, and the wait counts from there", async () => {
  let asked = 0;
  const slow = readers({ name: () => (asked++, after(30, "a.eth")) });
  const read = readHolderFacts(() => after(60, A), 1, slow, 45);
  assert.equal(asked, 0);
  assert.equal((await read.settle(true)).name, "a.eth");
  const found = readHolderFacts(
    () => A,
    1,
    readers(nothing, { name: async () => "chain.eth", kind: async () => KIND }),
  );
  await after(10);
  assert.equal((await found.settle(true)).name, "chain.eth");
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
