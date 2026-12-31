// P0 of verify-liquity-v2-event-prose.mjs: an event's block against the
// committed manifest's hash of it. The block's header counts the Trove's events
// ("Event #17 of 575"), which grows as the Trove trades, so the block is hashed
// with the manifest's count in that place and every other word is held.
// scripts/test/event-prose-manifest.test.mjs.

import { createHash } from "node:crypto";

export const blockHash = (block) => createHash("sha256").update(block).digest("hex").slice(0, 16);

/** The manifest's fixtures as the check reads them: each block's hash by
 *  event, and each Trove's event count. */
export const readManifest = ({ fixtures }) => ({
  hashes: new Map(fixtures.flatMap((f) => f.events.map((e) => [e.id, e.block]))),
  counts: new Map(fixtures.map((f) => [f.troveId, f.events.length])),
});

const HEADER = /^(Event #[\d,]+ of )([\d,]+)(?= · tx )/m;
const n = (v) => v.toLocaleString("en-US");

/** The event count a block's header states, null where it states none. */
export function statedTotal(block) {
  const of = HEADER.exec(block)?.[2];
  return of == null ? null : Number(of.replace(/,/g, ""));
}

/** `ok` is null for an event newer than the manifest, which has no hash to
 *  hold; `detail` says why it is not true. A block that counts fewer events
 *  than the manifest keeps its count, and fails. */
export function heldToManifest({ hashes, counts }, troveId, { id, n: at }, block) {
  const count = counts.get(troveId);
  const want = hashes.get(id);
  if (!want && count != null && at > count)
    return { ok: null, detail: `new since the manifest (${n(count)} events); P0 not held` };
  if (!want) return { ok: false, detail: "not in the manifest" };
  const now = statedTotal(block);
  if (now == null) return { ok: false, detail: "the block states no event count" };
  if (now < count) return { ok: false, detail: `the Trove has ${n(now)} events, the manifest ${n(count)}` };
  const got = blockHash(block.replace(HEADER, (_, lead) => lead + n(count)));
  return { ok: got === want, detail: `manifest ${want}, generator ${got}; run pnpm exports:liquity-v2` };
}
