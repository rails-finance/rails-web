// The blocks a LlamaLend page reads when it opens (lib/llamalend/flows.ts): the
// newest ones the server has not stored, a price and a position from one read.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync } from "node:fs";
const root = ${JSON.stringify(root)};
export async function resolve(spec, ctx, next) {
  const url = spec.startsWith("@/") ? root + spec.slice(2) : spec.startsWith(".") ? new URL(spec, ctx.parentURL).href : null;
  if (url) for (const e of [".ts", ".tsx"]) if (existsSync(new URL(url + e))) return { url: url + e, shortCircuit: true };
  return next(spec, ctx);
}`),
);
const { llamalendReadBlocks, LLAMALEND_BLOCK_READS } = await import("../../lib/llamalend/flows.ts");

const row = (block, price, stated) => ({
  block,
  price,
  collAfter: stated ? 1n : null,
  debtAfter: stated ? 1n : null,
});

test("a stored life asks for nothing", () => {
  assert.deepEqual(llamalendReadBlocks([row(1, 2, true), row(2, 2, true)]), []);
});

test("a block short of its price, its position or both is read once, the newest first", () => {
  const rows = [row(1, null, false), row(2, 2, true), row(3, 2, false), row(4, null, true), row(4, null, true)];
  assert.deepEqual(llamalendReadBlocks(rows), [4, 3, 1]);
});

test("past the cap the oldest are left out", () => {
  const rows = Array.from({ length: 400 }, (_, i) => row(i + 1, null, false));
  const blocks = llamalendReadBlocks(rows);
  assert.equal(LLAMALEND_BLOCK_READS, 36);
  assert.equal(blocks.length, 36);
  assert.deepEqual([blocks[0], blocks.at(-1)], [400, 365]);
});
