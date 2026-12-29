// A MakerDAO group counts its events under the names the page files each event
// under (lib/makerdao/action-names.ts), so the Type menu lists one name per kind
// and hiding a kind hides it in the groups too. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { buildMakerTimeline } = await import("../../lib/sources/api/makerdao-timeline.ts");
const { makerServedFolder } = await import("../../lib/sources/api/lender-folder-wire.ts");
const { getEventActionKey } = await import("../../lib/shared/event-filter-helpers.ts");
const { folderAdmits, folderMatchCount } = await import("../../lib/shared/timeline-folder-filter.ts");

const WAD = "1000000000000000000";
/** Each kind the index counts, with the row it counts. */
const KINDS = {
  "frob:open": { src: "frob", dink: WAD, dart: WAD, is_open: true },
  "frob:lock-draw": { src: "frob", dink: WAD, dart: WAD },
  "frob:lock-wipe": { src: "frob", dink: WAD, dart: `-${WAD}` },
  "frob:free-draw": { src: "frob", dink: `-${WAD}`, dart: WAD },
  "frob:free-wipe": { src: "frob", dink: `-${WAD}`, dart: `-${WAD}` },
  "frob:lock": { src: "frob", dink: WAD, dart: "0" },
  "frob:free": { src: "frob", dink: `-${WAD}`, dart: "0" },
  "frob:draw": { src: "frob", dink: "0", dart: WAD },
  "frob:wipe": { src: "frob", dink: "0", dart: `-${WAD}` },
  "frob:zero": { src: "frob", dink: "0", dart: "0" },
  grab: { src: "grab", dink: `-${WAD}`, dart: `-${WAD}` },
  "fork-out": { src: "fork-out", dink: `-${WAD}`, dart: `-${WAD}` },
  "fork-in": { src: "fork-in", dink: WAD, dart: WAD },
  give: { src: "give", dink: "0", dart: "0" },
  "lse-kick": { src: "lse-kick", dink: "0", dart: "0" },
  "lse-take": { src: "lse-take", dink: "0", dart: "0" },
  "lse-remove": { src: "lse-remove", dink: "0", dart: "0" },
};
const keys = Object.keys(KINDS);

/** The name the page files each kind's event under. */
const filed = (ilk) =>
  buildMakerTimeline({
    cdpId: "1",
    urn: `0x${"a".repeat(40)}`,
    ilk,
    owner: `0x${"b".repeat(40)}`,
    totalEvents: keys.length,
    cutoffBlock: null,
    rows: keys.map((k, i) => ({
      is_open: false,
      ...KINDS[k],
      ilk,
      tx_hash: `0x${String(i + 1).padStart(64, "0")}`,
      log_index: i,
      block_number: String(20_000_000 + i),
      block_timestamp: new Date((1_760_000_000 + i * 60) * 1000).toISOString(),
    })),
  }).events.map(getEventActionKey);

const group = (counts, extra = {}) => ({
  id: "f1",
  kind: "owner_run",
  count: counts.reduce((n, c) => n + c.count, 0),
  txCount: 5,
  ordinalFirst: 1,
  ordinalLast: 10,
  firstAt: 1_760_000_000,
  lastAt: 1_760_086_000,
  firstBlock: 1,
  lastBlock: 2,
  legs: [],
  counts,
  other: 0,
  stateBefore: null,
  stateAfter: null,
  outlier: null,
  flows: null,
  actors: null,
  byDay: [],
  ...extra,
});

for (const ilk of ["ETH-A", "LSEV2-SKY-A"])
  test(`${ilk}: a group's kinds carry the names its events are filed under`, () => {
    const { counts } = makerServedFolder(group(keys.map((key) => ({ key, count: 1 }))), ilk);
    assert.deepEqual(
      counts.map((c) => c.key),
      filed(ilk),
    );
  });

test("hiding a kind hides the groups that hold it alone, and takes its part of a mixed one", () => {
  const axes = (hidden) => ({
    hiddenActions: new Set(hidden),
    hiddenAssets: new Set(),
    hiddenCounterparties: new Set(),
    dateRange: null,
  });
  const deposits = makerServedFolder(group([{ key: "frob:lock", count: 25 }]), "ETH-A");
  assert.equal(folderAdmits(deposits, axes(["Deposit"])), false);
  assert.equal(folderAdmits(deposits, axes(["Repay DAI"])), true);
  const mixed = makerServedFolder(
    group(
      [
        { key: "frob:lock", count: 5 },
        { key: "frob:draw", count: 5 },
      ],
      { shape: ["frob:lock", "frob:draw"], cycles: 5 },
    ),
    "ETH-A",
  );
  assert.equal(folderMatchCount(mixed, axes(["Generate DAI"])), 5);
  assert.deepEqual(mixed.shape, ["Deposit", "Generate DAI"]);
});
