// The holder's name and kind come with the page (lib/shared/holder-facts.ts, rails-ops ui-jobs 1212): the page waits a
// short, bounded time for them, and what is late or failed is "not known". Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readHolderFacts } from "../../lib/shared/holder-facts.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const A = `0x${"Ab".repeat(20)}`;
const KIND = { kind: "safe", version: "1.4.1", block: 1 };
const after = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
const readers = (over = {}) => ({ name: async () => "a.eth", kind: async () => KIND, ipor: () => null, ...over });

test("what has answered is stated without a wait", async () => {
  const read = readHolderFacts(A, 1, readers(), 5_000);
  const t = Date.now();
  assert.deepEqual(await read.settle(), {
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
  const facts = await read.settle();
  assert.equal(facts.name, undefined);
  assert.equal(facts.kind, KIND);
  await read.done;
  assert.equal(facts.name, undefined);
});

test("a failed read is not known; no name is null", async () => {
  const none = await readHolderFacts(A, 1, readers({ name: async () => null })).settle();
  assert.equal(none.name, null);
  const failed = readHolderFacts(
    A,
    1,
    readers({ name: () => Promise.reject(new Error("down")), kind: async () => undefined }),
  );
  assert.deepEqual([(await failed.settle()).name, (await failed.settle()).kind], [undefined, undefined]);
  await failed.done;
});

test("a holder the page's read names starts the reads when it is known, and the wait counts from there", async () => {
  let asked = 0;
  const slow = readers({ name: () => (asked++, after(30, "a.eth")) });
  const read = readHolderFacts(after(60, A), 1, slow, 45);
  assert.equal(asked, 0);
  assert.equal((await read.settle()).name, "a.eth");
  for (const owner of [null, undefined, "12", Promise.resolve(null), Promise.reject(new Error("down"))])
    assert.equal(await readHolderFacts(owner, 1, readers()).settle(), null);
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
      [page, ...parts].some((s) => /startHolderFacts\(/.test(s) && /<HolderFactsGate read=/.test(s)),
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
    [...readFileSync(path.join(REPO, f), "utf8").matchAll(/<HolderFactsGate read=\{([^}]*)\}/g)].map((m) => [f, m[1]]),
  );
  assert.ok(gates.length > 30);
  assert.deepEqual(
    gates.filter(([, read]) => /\?/.test(read)),
    [],
    "reads that have started run on after the gate is given null",
  );
});
