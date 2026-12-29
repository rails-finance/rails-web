// The day whose close a market note's pane states (lib/shared/note-moment.ts): the note's day, or the
// day before where the position's event on that day came after it, and none where no close the page
// holds is the position's at that moment. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/note-moment-"));
let noteMoment;
try {
  const outfile = join(dir, "m.mjs");
  await esbuild.build({
    entryPoints: [join(ROOT, "lib/shared/note-moment.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  ({ noteMoment } = await import(pathToFileURL(outfile).href));
} finally {
  rmSync(dir, { recursive: true });
}

const DAY = 86_400;
const D0 = 20_000;
const at = (day, hour) => (D0 + day) * DAY + hour * 3600;
/** Events at noon on days 0, 5 and 9 of twelve; ten ETH held, less one after each event. */
const events = [0, 5, 9].map((d) => ({ ts: at(d, 12) }));
const held = Array.from({ length: 13 }, (_, i) => [
  { side: "collateral", symbol: "ETH", amount: i < 5 ? 10 : i < 9 ? 9 : 8, usd: 1000 },
]);
const model = {
  start: D0 * DAY * 1000,
  liveStop: 12,
  eventDays: [0, 5, 9],
  heldAt: held,
  heldWithout: new Map(),
  valued: held.map(() => ({ collateral: 1000, debt: 0 })),
  words: {},
  daily: true,
};
const closeOf = (when) => {
  const r = noteMoment(model, events, when);
  return "moment" in r ? [r.moment.day - D0, r.moment.sides.collateral.assets[0].recorded] : r.none;
};

test("a note on a day with no event stands at that day's close", () => {
  assert.deepEqual(closeOf({ ts: at(7, 3), since: at(5, 12) }), [7, 9]);
});
test("a note before that day's event stands at the close before, never at the later balance", () => {
  assert.deepEqual(closeOf({ ts: at(9, 3), since: at(5, 12) }), [8, 9]);
});
test("a note after an event of its own day states no balance, and says why", () => {
  assert.match(closeOf({ ts: at(5, 20), since: at(5, 12) }), /changed earlier that day/);
});
test("a live note, and a page with no daily balances, say so", () => {
  assert.match(closeOf({ ts: at(12, 1), live: true }), /Up to date/);
  assert.match(noteMoment(null, events, { ts: at(7, 3) }).none, /no daily balances/);
});
test("a day with no close held says so, for the charts too; a note the page places on no day leaves them be", () => {
  const today = noteMoment(model, events, { ts: at(12, 1) });
  assert.match(today.none, /not closed yet/);
  assert.equal(today.noClose, "No close yet for 16 Oct '24");
  const before = noteMoment(model, events, { ts: at(-2, 1) });
  assert.match(before.none, /holds no balance for that day/);
  assert.equal(before.noClose, "No balance held for 2 Oct '24");
  for (const when of [
    { ts: at(12, 1), live: true },
    { ts: at(5, 20), since: at(5, 12) },
  ])
    assert.equal(noteMoment(model, events, when).noClose, undefined);
  assert.equal(noteMoment(null, events, { ts: at(7, 3) }).noClose, undefined);
});
