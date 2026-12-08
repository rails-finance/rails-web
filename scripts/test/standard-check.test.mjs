// check:standard's rules (rails-ops ui-jobs 1005 and 1006), on fixtures: the
// manifest of the Liquity V2 standard per explorer against the reference's S
// rows, the roster, and the `{ off, standard }` opt-outs read from source.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { checkOptOuts, checkStandard, countEntries, parseReferenceRows, readOptOuts } from "../lib/standard-check.mjs";
import { idsForFile } from "../lib/standard-places.mjs";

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

const off = (row, reason = "Not built here yet (standard 3.2).") => ({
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
    "liquity S2 is true in the manifest, and components/x.tsx:12 switches it off. Turn the feature on, or make the entry a { gap } or { na } with its reason.",
    "morpho S2 is true in the manifest, and components/x.tsx:12 switches it off. Turn the feature on, or make the entry a { gap } or { na } with its reason.",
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

test("a listed conflict stands as a finding, and one that no longer occurs fails", () => {
  const f = base();
  f.optOuts = [{ ...off("S2"), ids: ["liquity"] }];
  const conflicts = [{ id: "liquity", row: "S2", where: "components/x.tsx" }];
  assert.deepEqual(checkStandard({ ...f, conflicts }), []);
  assert.deepEqual(checkOptOuts({ ...f, conflicts }).standing, ["liquity S2 at components/x.tsx:12"]);
  assert.deepEqual(checkStandard({ ...f, optOuts: [], conflicts }), [
    "CONFLICTS lists liquity S2 at components/x.tsx, and no opt-out there cites it now: remove it from CONFLICTS in scripts/check-standard.mjs.",
  ]);
});

test("opt-outs are read from source, on one line or across lines, and a stray standard key is named", () => {
  const src = [
    'const a = { walletSearch: { off: "Searches its own rows (standard 3.2).", standard: "S11" } };',
    "const b = {",
    "  ledgers: {",
    "    off: `A trade holds no balance in ${NAME}.`,",
    '    standard: "S129",',
    "  },",
    "};",
    'const c = { off: reasonOf(x), standard: "S57" };',
    'const d = { off: "", standard: "S52" };',
  ].join("\n");
  assert.deepEqual(readOptOuts(src), {
    found: [
      { line: 1, row: "S11", reason: "Searches its own rows (standard 3.2)." },
      { line: 3, row: "S129", reason: "A trade holds no balance in ." },
      { line: 9, row: "S52", reason: "" },
    ],
    unread: [8],
  });
});

test("a file resolves to the explorers of its longest prefix, or of the roster route it sits under", () => {
  const places = { "components/protocol/liquity/": ["liquity"], "components/protocol/liquity/v1-": ["liquity-v1"] };
  const routes = { "app/(app)/ethereum/morpho/": "morpho" };
  assert.deepEqual(idsForFile("components/protocol/liquity/sp-event-card.tsx", places, routes), ["liquity"]);
  assert.deepEqual(idsForFile("components/protocol/liquity/v1-sp-event-card.tsx", places, routes), ["liquity-v1"]);
  assert.deepEqual(idsForFile("app/(app)/ethereum/morpho/[positionId]/position-view.tsx", places, routes), ["morpho"]);
  assert.equal(idsForFile("components/protocol/pendle/pendle-event-card.tsx", places, routes), null);
});
