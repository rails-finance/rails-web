// The Liquity V2 manifest check (scripts/verify/lib/event-prose-manifest.mjs)
// over blocks the generator writes from a saved Trove: a Trove that gained an
// event passes, a changed word or a lost event fails. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { blockHash, heldToManifest, readManifest, statedTotal } from "../verify/lib/event-prose-manifest.mjs";

registerAppResolver();
const { liquityPositionProse, liquityTroveHistory } = await import("../../lib/liquity/event-prose-position.ts");
const { liquityEventMarkdown } = await import("../../lib/liquity/event-markdown.ts");

const saved = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v2-trove-page/sample2.json", import.meta.url), "utf8"),
);
const EVENTS = liquityTroveHistory(saved.timeline.events);
const TROVE = saved.troveId ?? "1";

/** Each event with its block, of the Trove's first `count` events. */
const written = (count) =>
  liquityPositionProse({
    ...{ branch: saved.collateralType, troveId: TROVE, events: EVENTS.slice(0, count), trove: null },
    ...{ dailyColl: null, priceToday: 3_000, now: EVENTS.at(-1).timestamp + 86_400, site: "https://rails.finance" },
  }).map((r) => ({ e: { id: r.event.id, n: r.c.n }, block: liquityEventMarkdown(r.p, r.c, r.l3, "ref") }));
const manifestOf = (rows) =>
  readManifest({
    fixtures: [{ troveId: TROVE, events: rows.map((r) => ({ id: r.e.id, block: blockHash(r.block) })) }],
  });
const verdicts = (manifest, rows) => rows.map((r) => heldToManifest(manifest, TROVE, r.e, r.block).ok);

const ALL = EVENTS.length;
const before = written(ALL - 1);
const manifest = manifestOf(before);

test("a Trove as the manifest has it passes", () => {
  assert.ok(before.length > 5);
  assert.deepEqual(new Set(verdicts(manifest, before)), new Set([true]));
});

test("a Trove with one event more passes, and the new event is not held", () => {
  const now = written(ALL);
  assert.notEqual(blockHash(now[0].block), blockHash(before[0].block));
  assert.deepEqual(verdicts(manifest, now), [...before.map(() => true), null]);
});

test("a changed word, number or place fails, with an event more or without", () => {
  for (const rows of [before, written(ALL)]) {
    const [{ e, block }] = rows;
    const ok = (changed) => {
      assert.notEqual(changed, block);
      return heldToManifest(manifest, TROVE, e, changed).ok;
    };
    assert.equal(ok(block.replace("Trove", "trove")), false);
    assert.equal(ok(block.replace("Event #1 of", "Event #2 of")), false);
    assert.equal(ok(block.replace(/ of (\d+) · tx/, " in $1 · tx")), false);
    assert.equal(ok(`${block}.`), false);
  }
});

test("a Trove with fewer events than the manifest fails", () => {
  const rows = written(ALL - 2);
  assert.deepEqual(new Set(verdicts(manifest, rows)), new Set([false]));
  assert.match(
    heldToManifest(manifest, TROVE, rows[0].e, rows[0].block).detail,
    /the Trove has \d+ events, the manifest/,
  );
});

test("an event the manifest lacks, numbered within its count, fails", () => {
  const [{ block }] = before;
  assert.equal(heldToManifest(manifest, TROVE, { id: "0x0_1", n: 1 }, block).ok, false);
});

test("the total a block states is the Trove's row count, and a wrong one is seen though the hash holds", () => {
  const rows = written(ALL);
  assert.deepEqual(new Set(rows.map((r) => statedTotal(r.block))), new Set([rows.length]));
  const [{ e, block }] = rows;
  const wrong = block.replace(` of ${ALL} · tx`, ` of ${ALL + 7} · tx`);
  assert.equal(heldToManifest(manifest, TROVE, e, wrong).ok, true);
  assert.equal(statedTotal(wrong), ALL + 7);
  assert.notEqual(statedTotal(wrong), rows.length);
  assert.equal(statedTotal("Event #1 of 1,204 · tx 0x1…"), 1_204);
  assert.equal(statedTotal("No header"), null);
});

test("a count past 999 is read and written with its comma", () => {
  const block = (count) => `Event #17 of ${count} · tx 0x1… · https://rails.finance/\n\nSaid.`;
  const events = Array.from({ length: 1_200 }, (_, i) => ({ id: `e${i + 1}`, block: blockHash(block("1,200")) }));
  const long = readManifest({ fixtures: [{ troveId: TROVE, events }] });
  const ok = (count) => heldToManifest(long, TROVE, { id: "e17", n: 17 }, block(count)).ok;
  assert.deepEqual([ok("1,200"), ok("1,201"), ok("1,199")], [true, true, false]);
});
