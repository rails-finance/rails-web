// check:standard's rules (rails-ops ui-jobs 1005), on fixtures: the manifest
// of the Liquity V2 standard per explorer against the reference's S rows, the
// roster and the explorers' opt-outs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { checkStandard, countEntries, parseReferenceRows } from "../lib/standard-check.mjs";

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

test("an opt-out of a feature the manifest marks true fails", () => {
  const f = base();
  f.optOuts = [
    { where: "lib/liquity/explorer.ts", prop: "eventMarkdown: { missing }", ids: ["liquity"], rows: ["S2"] },
  ];
  const errors = checkStandard(f);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^liquity S2 is true in the manifest, and lib\/liquity\/explorer\.ts switches it off/);
});

test("an opt-out of a feature marked gap or na passes", () => {
  const f = base();
  f.optOuts = [{ where: "components/x.tsx", prop: "exports: null", ids: ["morpho"], rows: ["S1", "S2"] }];
  assert.deepEqual(checkStandard(f), []);
});
