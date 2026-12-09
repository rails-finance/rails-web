// check:standard's rules (rails-ops ui-jobs 1005 and 1006), on fixtures: the
// manifest of the Liquity V2 standard per explorer against the reference's S
// rows, the roster, and the `{ off, standard }` and `{ none, standard }`
// opt-outs read from source.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  checkOptOuts,
  checkStandard,
  conflictEntries,
  countEntries,
  isOptOutReasonLine,
  parseReferenceRows,
  readOptOuts,
} from "../lib/standard-check.mjs";
import { explorersByFile, idsForFile, notDrawnErrors, routeIdOf } from "../lib/standard-places.mjs";
import { featureOn, isOff } from "../../lib/shared/feature-off.ts";

const REFERENCE = `# The Liquity V2 standard

### S1. Title row with the protocol's name  H3, H3.2
- The explorer's name.
- Applies to: \`all\`.

### S2. Sections menu  H5
- Applies to: \`lending\`.
`;

const base = () => ({
  docRows: ["S1", "S2"],
  rowIds: ["S1", "S2"],
  manifest: {
    liquity: { S1: true, S2: true },
    morpho: { S1: { gap: "standard 3.24" }, S2: { na: "Morpho states no menu." } },
  },
  rosterIds: ["liquity", "morpho", "ebisu"],
  onSiteIds: ["liquity", "morpho"],
  optOuts: [],
});

test("the reference's S rows are read with their titles and applies lines", () => {
  assert.deepEqual(parseReferenceRows(REFERENCE), [
    { id: "S1", title: "Title row with the protocol's name", applies: "`all`." },
    { id: "S2", title: "Sections menu", applies: "`lending`." },
  ]);
});

test("a whole manifest passes", () => {
  assert.deepEqual(checkStandard(base()), []);
});

test("an explorer on the site with no entries fails", () => {
  const f = base();
  f.onSiteIds.push("ebisu");
  const errors = checkStandard(f);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^ebisu is on the site and has no entries/);
});

test("an explorer missing an entry for an S row fails", () => {
  const f = base();
  delete f.manifest.morpho.S2;
  const errors = checkStandard(f);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^morpho has no entry for S2: add \{ gap/);
});

test("an na or gap with an empty reason fails", () => {
  const f = base();
  f.manifest.morpho = { S1: { gap: "" }, S2: { na: "  " } };
  const errors = checkStandard(f);
  assert.deepEqual(errors, [
    "morpho S1: gap has an empty reason: write one.",
    "morpho S2: na has an empty reason: write one.",
  ]);
});

test("a false or null entry fails with a message and is left out of the counts", () => {
  const f = base();
  f.manifest.morpho.S1 = false;
  f.manifest.morpho.S2 = null;
  assert.deepEqual(checkStandard(f), [
    'morpho S1: the entry must be true, { na: "<reason>" } or { gap: "<row>" }.',
    'morpho S2: the entry must be true, { na: "<reason>" } or { gap: "<row>" }.',
  ]);
  assert.deepEqual(countEntries(f.manifest), { true: 2, na: 0, gap: 0, unchecked: 0 });
});

test("a manifest row the reference does not define fails", () => {
  const f = base();
  f.manifest.liquity.S9 = true;
  assert.deepEqual(checkStandard(f), [
    "liquity has an entry for S9, which the reference does not define: remove it from lib/shared/standard.ts.",
  ]);
});

test("a rows file ahead of the reference fails", () => {
  const f = base();
  f.rowIds.push("S3");
  assert.match(checkStandard(f)[0], /^S3 is in lib\/shared\/standard-rows\.ts and not in the reference/);
});

test("a new S row in the reference fails until every explorer has a gap entry for it", () => {
  const f = base();
  f.docRows.push("S3");
  const errors = checkStandard(f);
  assert.match(
    errors[0],
    /^S3 is in the reference and not in lib\/shared\/standard-rows\.ts: .*add a \{ gap: .* to every explorer/,
  );
  assert.match(errors[1], /^liquity has no entry for S3: add \{ gap/);
  assert.match(errors[2], /^morpho has no entry for S3: add \{ gap/);

  f.rowIds.push("S3");
  f.manifest.liquity.S3 = { gap: "standard 3.76" };
  f.manifest.morpho.S3 = { gap: "standard 3.76" };
  assert.deepEqual(checkStandard(f), []);
});

test("a manifest id off the roster fails", () => {
  const f = base();
  f.manifest.velodrome = { S1: { gap: "unchecked" }, S2: { gap: "unchecked" } };
  assert.deepEqual(checkStandard(f), [
    "velodrome is in the manifest and not on the roster (lib/shared/protocols.ts): remove it from the manifest, or add it to the roster.",
  ]);
});

const off = (row, reason = "Not built here yet.") => ({
  where: "components/x.tsx:12",
  ids: ["liquity", "morpho"],
  row,
  reason,
});

test("an opt-out of a row the manifest marks true for an explorer the file serves fails", () => {
  const f = base();
  f.manifest.morpho.S2 = true;
  f.optOuts = [off("S2")];
  assert.deepEqual(checkStandard(f), [
    "liquity S2 is true in the manifest, and components/x.tsx:12 switches it off. Turn the feature on, make the opt-out a { none } where the surface has none by design, or make the entry a { gap } or { na } with its reason.",
    "morpho S2 is true in the manifest, and components/x.tsx:12 switches it off. Turn the feature on, make the opt-out a { none } where the surface has none by design, or make the entry a { gap } or { na } with its reason.",
  ]);
});

test("an opt-out of a row marked gap or na passes, and a file serving no explorer ties none", () => {
  const f = base();
  f.optOuts = [
    { ...off("S1"), ids: ["morpho"] },
    { ...off("S2"), ids: ["morpho"] },
    { ...off("S2"), ids: [] },
  ];
  assert.deepEqual(checkStandard(f), []);
});

test("an opt-out citing a row the reference does not define fails", () => {
  const f = base();
  f.optOuts = [{ ...off("S9"), ids: ["morpho"] }];
  assert.deepEqual(checkStandard(f), [
    "components/x.tsx:12: { off } cites S9, which is not an S row of the reference: name the row the feature serves.",
  ]);
});

test("an opt-out with an empty reason fails", () => {
  const f = base();
  f.optOuts = [{ ...off("S1", "  "), ids: ["morpho"] }];
  assert.deepEqual(checkStandard(f), [
    "components/x.tsx:12: { off } for S1 has an empty reason: write why the feature is off.",
  ]);
});

const none = (row, reason = "This surface has none by design.") => ({ ...off(row, reason), kind: "none" });

test("a { none } of a row the manifest marks true passes with no finding", () => {
  const f = base();
  f.optOuts = [{ ...none("S1"), ids: ["liquity"] }];
  assert.deepEqual(checkStandard(f), []);
  assert.deepEqual(checkOptOuts(f).standing, []);
});

test("a { none } with an empty reason or an unknown row fails", () => {
  const f = base();
  f.optOuts = [
    { ...none("S1", " "), ids: ["liquity"] },
    { ...none("S9"), ids: ["liquity"] },
  ];
  assert.deepEqual(checkStandard(f), [
    "components/x.tsx:12: { none } for S1 has an empty reason: write why the surface has none.",
    "components/x.tsx:12: { none } cites S9, which is not an S row of the reference: name the row the feature serves.",
  ]);
});

test("a listed conflict stands as a finding, and one that no longer occurs fails", () => {
  const f = base();
  f.optOuts = [{ ...off("S2"), ids: ["liquity"] }];
  const conflicts = [{ id: "liquity", row: "S2", where: "components/x.tsx", count: 1 }];
  assert.deepEqual(checkStandard({ ...f, conflicts }), []);
  assert.deepEqual(checkOptOuts({ ...f, conflicts }).standing, ["liquity S2 at components/x.tsx:12"]);
  assert.deepEqual(checkStandard({ ...f, optOuts: [], conflicts }), [
    "CONFLICTS lists liquity S2 at components/x.tsx, and no opt-out there cites it now: remove it from CONFLICTS in scripts/check-standard.mjs.",
  ]);
});

test("a second opt-out of a listed row in the same file fails, and so does one fewer than listed", () => {
  const f = base();
  f.optOuts = [
    { ...off("S2"), ids: ["liquity"] },
    { ...off("S2"), ids: ["liquity"], where: "components/x.tsx:40" },
  ];
  const errors = checkStandard({
    ...f,
    conflicts: [{ id: "liquity", row: "S2", where: "components/x.tsx", count: 1 }],
  });
  assert.equal(errors.length, 2);
  assert.match(
    errors[0],
    /^liquity S2 is true in the manifest, and components\/x\.tsx switches it off 2 times where CONFLICTS lists 1 \(components\/x\.tsx:12\)/,
  );
  assert.match(errors[1], /\(components\/x\.tsx:40\)/);
  const fewer = checkStandard({ ...f, conflicts: [{ id: "liquity", row: "S2", where: "components/x.tsx", count: 3 }] });
  assert.match(fewer[0], /switches it off 2 times where CONFLICTS lists 3/);
});

test("opt-outs are read from source, on one line or across lines, and a stray standard key is named", () => {
  const src = [
    'const a = { walletSearch: { off: "Searches the listing rows.", standard: "S11" } };',
    "const b = {",
    "  ledgers: {",
    "    off: `A trade holds no balance in ${NAME}.`,",
    '    standard: "S129",',
    "  },",
    "};",
    'const c = { off: reasonOf(x), standard: "S57" };',
    'const d = { off: "", standard: "S52" };',
    'const e = { none: "A deposit has no history to export.", standard: "S57" };',
  ].join("\n");
  assert.deepEqual(readOptOuts(src), {
    found: [
      { line: 1, kind: "off", row: "S11", reason: "Searches the listing rows." },
      { line: 3, kind: "off", row: "S129", reason: "A trade holds no balance in ." },
      { line: 9, kind: "off", row: "S52", reason: "" },
      { line: 10, kind: "none", row: "S57", reason: "A deposit has no history to export." },
    ],
    unread: [8],
  });
});
test("CONFLICTS flattens to one entry per explorer, and a file and row listed twice fails", () => {
  const one = { where: "components/x.tsx", row: "S2", ids: { liquity: 1, ebisu: 2 } };
  assert.deepEqual(conflictEntries([one]), {
    entries: [
      { id: "liquity", row: "S2", where: "components/x.tsx", count: 1 },
      { id: "ebisu", row: "S2", where: "components/x.tsx", count: 2 },
    ],
    errors: [],
  });
  const twice = conflictEntries([one, { ...one, ids: { liquity: 3 } }]);
  assert.equal(twice.entries.length, 2);
  assert.deepEqual(twice.errors, [
    "CONFLICTS lists S2 at components/x.tsx twice: merge the two entries' explorers into one.",
  ]);
});

// A repo in miniature: two explorers' routes, a card each, a card both draw
// through a fork module, and a file no route imports.
const SOURCES = new Map([
  ["app/(app)/ethereum/liquity-v2/(views)/page.tsx", 'import { A } from "@/components/protocol/liquity/sp-card";'],
  [
    "app/(app)/ethereum/ebisu/[troveId]/trove-view.tsx",
    'import { Fork } from "../../../../../lib/liquity-fork/view";\nconst L = dynamic(() => import("@/components/shared/lazy"));',
  ],
  ["lib/liquity-fork/view.ts", 'export { A } from "@/components/protocol/liquity/sp-card";'],
  [
    "components/protocol/liquity/sp-card.tsx",
    [
      'import type { X } from "./types";',
      'import { type Y, type Z } from "./named-types";',
      'export type { W } from "./re-types";',
      'import { type V, drawRow } from "./mixed";',
      'import type Default from "./default-type";',
      'import Value, { type A } from "./value-default";',
      'export { type B } from "./re-named-type";',
      'import {\n  type C,\n  type D,\n} from "./multi-type";',
      'import "./side-effect";',
    ].join("\n"),
  ],
  ["components/protocol/liquity/types.ts", ""],
  ["components/protocol/liquity/named-types.ts", ""],
  ["components/protocol/liquity/re-types.ts", ""],
  ["components/protocol/liquity/mixed.tsx", ""],
  ["components/protocol/liquity/default-type.ts", ""],
  ["components/protocol/liquity/value-default.tsx", ""],
  ["components/protocol/liquity/re-named-type.ts", ""],
  ["components/protocol/liquity/multi-type.ts", ""],
  ["components/protocol/liquity/side-effect.ts", ""],
  ["components/shared/lazy.tsx", ""],
  ["components/protocol/pendle/pendle-event-card.tsx", ""],
  ["components/home/hero.tsx", 'import { A } from "@/components/protocol/liquity/sp-card";'],
]);
const ROUTES = { "/ethereum/liquity-v2": "liquity", "/ethereum/ebisu": "ebisu" };

test("a file serves every explorer whose route reaches it through imports, re-exports and dynamic imports", () => {
  const byFile = explorersByFile(SOURCES, ROUTES);
  assert.deepEqual(byFile.get("components/protocol/liquity/sp-card.tsx"), ["ebisu", "liquity"]);
  assert.deepEqual(byFile.get("components/protocol/liquity/side-effect.ts"), ["ebisu", "liquity"]);
  assert.deepEqual(byFile.get("components/shared/lazy.tsx"), ["ebisu"]);
  assert.deepEqual(idsForFile("app/(app)/ethereum/liquity-v2/(views)/page.tsx", byFile), ["liquity"]);
});

test("a type-only import or re-export is no edge, and one value import among types is", () => {
  const byFile = explorersByFile(SOURCES, ROUTES);
  assert.equal(byFile.get("components/protocol/liquity/types.ts"), undefined);
  assert.equal(byFile.get("components/protocol/liquity/named-types.ts"), undefined);
  assert.equal(byFile.get("components/protocol/liquity/re-types.ts"), undefined);
  assert.deepEqual(byFile.get("components/protocol/liquity/mixed.tsx"), ["ebisu", "liquity"]);
  assert.equal(byFile.get("components/protocol/liquity/default-type.ts"), undefined);
  assert.deepEqual(byFile.get("components/protocol/liquity/value-default.tsx"), ["ebisu", "liquity"]);
  assert.equal(byFile.get("components/protocol/liquity/re-named-type.ts"), undefined);
  assert.equal(byFile.get("components/protocol/liquity/multi-type.ts"), undefined);
});

test("NOT_DRAWN takes an explorer off a card it imports and never draws, and a stale or bare entry fails", () => {
  const byFile = explorersByFile(SOURCES, ROUTES);
  const card = "components/protocol/liquity/sp-card.tsx";
  const notDrawn = [{ file: card, ids: ["ebisu"], why: "The fork's page passes no runs." }];
  assert.deepEqual(idsForFile(card, byFile, [], notDrawn), ["liquity"]);
  assert.deepEqual(idsForFile(card, byFile, []), ["ebisu", "liquity"]);
  assert.deepEqual(notDrawnErrors(byFile, notDrawn), []);
  assert.deepEqual(notDrawnErrors(byFile, [{ file: card, ids: ["pendle"], why: " " }]), [
    `NOT_DRAWN entry for ${card} has no reason: name the render gate the page does not open.`,
    `NOT_DRAWN lists pendle for ${card}, and no route of pendle imports it now: remove it from NOT_DRAWN in scripts/lib/standard-places.mjs.`,
  ]);
});

test("a file no route reaches serves no known explorer, unless NO_EXPLORER names it", () => {
  const byFile = explorersByFile(SOURCES, ROUTES);
  assert.equal(idsForFile("components/protocol/pendle/pendle-event-card.tsx", byFile), null);
  assert.deepEqual(idsForFile("components/home/hero.tsx", byFile), []);
  assert.equal(routeIdOf("app/(map)/ethereum/liquity-v2/map/[address]/page.tsx", ROUTES), "liquity");
  assert.equal(routeIdOf("app/(app)/wallet/[address]/page.tsx", ROUTES), null);
});

test("check:prose skips an opt-out's reason, and only where a standard key sits beside it", () => {
  const lines = [
    '  ledgers: { off: "A run moves no asset.", standard: "S129" },',
    "  learnMore: {",
    "    off:",
    '      "A long reason Prettier wrapped onto its own line.",',
    '    standard: "S132",',
    "  },",
    '  label: { off: "Turned off", on: "Turned on" },',
    '  x: { off: "A reason with no row." },',
    "  y: 1,",
    '  exports: { none: "A deposit has no history to export.", standard: "S57" },',
  ];
  assert.equal(isOptOutReasonLine(lines, 0), true);
  assert.equal(isOptOutReasonLine(lines, 3), true);
  assert.equal(isOptOutReasonLine(lines, 6), false);
  assert.equal(isOptOutReasonLine(lines, 7), false);
  assert.equal(isOptOutReasonLine(lines, 9), true);
});

test("isOff tells an opt-out from a value, and featureOn reads the value or nothing", () => {
  const offed = { off: "No exports on this card.", standard: "S57" };
  assert.equal(isOff(offed), true);
  assert.equal(isOff({ markdown: {} }), false);
  assert.equal(isOff(undefined), false);
  assert.equal(isOff(null), false);
  assert.equal(isOff("card"), false);
  assert.equal(featureOn(offed), undefined);
  assert.deepEqual(featureOn({ markdown: {} }), { markdown: {} });
  assert.equal(featureOn(undefined), undefined);
  const none = { none: "A deposit has no history to export.", standard: "S57" };
  assert.equal(isOff(none), true);
  assert.equal(featureOn(none), undefined);
});
