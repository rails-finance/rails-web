#!/usr/bin/env node
// check:standard — the manifest of the Liquity V2 standard (lib/shared/standard.ts,
// rails-ops ui-jobs 1005) against the reference, the roster and the code.
//
// It fails when an explorer on the site has no entries, when an explorer lacks
// an entry for an S row, when an `na` or `gap` has an empty reason, when the S
// rows of the manifest and of the reference differ, and when an explorer's code
// switches off a feature its manifest marks `true` (below).
//
// Run it as:
//
//   npm run check:standard                    check
//   npm run check:standard -- --write-rows    regenerate lib/shared/standard-rows.ts
//
// REFERENCE sets the path of the reference doc the S rows are read from; it
// defaults to ../rails-ops/reference/liquity-v2-standard.md.
//
// It reads every `{ off, standard }` opt-out (lib/shared/feature-off.ts,
// ui-jobs 1006) in app/, components/, content/, hooks/ and lib/, ties the file
// to the explorers whose routes import it (scripts/lib/standard-places.mjs),
// and fails where the cited S row does not exist,
// where the reason is empty, or where the manifest marks the row `true` for
// one of those explorers. CONFLICTS lists the last kind as standing findings.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  checkStandard,
  checkOptOuts,
  countEntries,
  parseReferenceRows,
  readOptOuts,
  rowsModule,
} from "./lib/standard-check.mjs";
import { explorersByFile, idsForFile } from "./lib/standard-places.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REFERENCE = resolve(
  process.env.REFERENCE ?? join(ROOT, "..", "rails-ops", "reference", "liquity-v2-standard.md"),
);
const ROWS_FILE = join(ROOT, "lib", "shared", "standard-rows.ts");

if (!existsSync(REFERENCE)) {
  console.error(`No reference at ${REFERENCE} (set REFERENCE=…).`);
  process.exit(1);
}
const docRows = parseReferenceRows(readFileSync(REFERENCE, "utf8"));

if (process.argv.includes("--write-rows")) {
  writeFileSync(ROWS_FILE, rowsModule(docRows));
  spawnSync("npx", ["prettier", "--write", ROWS_FILE], { stdio: "inherit", cwd: ROOT });
  console.log(`standard: wrote ${docRows.length} rows to ${ROWS_FILE}`);
  process.exit(0);
}

const { STANDARD } = await import("../lib/shared/standard.ts");
const { STANDARD_ROWS } = await import("../lib/shared/standard-rows.ts");
const { PROTOCOLS } = await import("../lib/shared/protocols.ts");

// Opt-outs of a row the manifest marks true for an explorer the file serves
// (ui-jobs 1006's findings), by file and row, with how many opt-outs in the
// file cite the row for each explorer: each
// stands until the feature is turned on there or the entry is ruled. The check
// fails where the file holds more of them (a new opt-out) or fewer (a stale
// entry).
const CONFLICTS = [
  {
    where: "app/(app)/ethereum/liquity-v1/stability-pool/[wallet]/deposit-view.tsx",
    row: "S68",
    ids: { "liquity-v1": 1 },
  },
  { where: "app/(app)/ethereum/liquity-v1/staking/[wallet]/stake-view.tsx", row: "S68", ids: { "liquity-v1": 1 } },
  { where: "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx", row: "S106", ids: { liquity: 1 } },
  { where: "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx", row: "S86", ids: { liquity: 1 } },
  { where: "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx", row: "S95", ids: { liquity: 1 } },
  { where: "app/(app)/ethereum/sky-savings/[holder]/position-view.tsx", row: "S106", ids: { "sky-savings": 1 } },
  {
    where: "components/protocol/aave-v3/aave-family-emode-switch-card.tsx",
    row: "S129",
    ids: { "aave-v3-arbitrum": 1, "aave-v3-base": 1, seamless: 1, spark: 1 },
  },
  {
    where: "components/protocol/aave-v3/aave-v3-ct-event-card.tsx",
    row: "S129",
    ids: { "aave-v3-arbitrum": 2, "aave-v3-base": 2, seamless: 2 },
  },
  { where: "components/protocol/aave-v4/aave-v4-spoke-card.tsx", row: "S57", ids: { "aave-v4": 1, "aave-v4-base": 1 } },
  { where: "components/protocol/asymmetry/asymmetry-position-card.tsx", row: "S53", ids: { asymmetry: 1 } },
  { where: "components/protocol/basedollar/basedollar-position-card.tsx", row: "S53", ids: { basedollar: 1 } },
  { where: "components/protocol/cow/cow-aave-swap-card.tsx", row: "S104", ids: { "aave-v4": 1 } },
  { where: "components/protocol/cow/cow-aave-swap-card.tsx", row: "S132", ids: { "aave-v3": 1, "aave-v4": 1 } },
  { where: "components/protocol/cow/cow-account-card.tsx", row: "S57", ids: { cow: 1 } },
  { where: "components/protocol/dolomite/dolomite-event-detail.tsx", row: "S129", ids: { dolomite: 1 } },
  { where: "components/protocol/ebisu/ebisu-position-card.tsx", row: "S53", ids: { ebisu: 1 } },
  { where: "components/protocol/fluid/fluid-round-trip-card.tsx", row: "S129", ids: { fluid: 1 } },
  { where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx", row: "S104", ids: { liquity: 1 } },
  {
    where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx",
    row: "S129",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1, liquity: 1, "liquity-v1": 1 },
  },
  {
    where: "components/protocol/liquity/delegate-adjust-run-card.tsx",
    row: "S129",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1, liquity: 1 },
  },
  {
    where: "components/protocol/liquity/delegate-adjust-run-card.tsx",
    row: "S132",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1, liquity: 1 },
  },
  { where: "components/protocol/liquity/redeemer-card.tsx", row: "S52", ids: { liquity: 1 } },
  { where: "components/protocol/liquity/redeemer-card.tsx", row: "S53", ids: { liquity: 1 } },
  { where: "components/protocol/liquity/redeemer-event-card.tsx", row: "S104", ids: { liquity: 1 } },
  { where: "components/protocol/liquity/redeemer-event-card.tsx", row: "S129", ids: { liquity: 1 } },
  { where: "components/protocol/liquity/redeemer-event-card.tsx", row: "S132", ids: { liquity: 1 } },
  {
    where: "components/protocol/liquity/sp-deposit-card.tsx",
    row: "S52",
    ids: { asymmetry: 2, basedollar: 2, ebisu: 2, liquity: 2 },
  },
  {
    where: "components/protocol/liquity/sp-deposit-card.tsx",
    row: "S53",
    ids: { asymmetry: 2, basedollar: 2, ebisu: 2, liquity: 2 },
  },
  {
    where: "components/protocol/liquity/sp-deposit-card.tsx",
    row: "S57",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1 },
  },
  {
    where: "components/protocol/liquity/sp-deposit-page.tsx",
    row: "S68",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1, liquity: 1 },
  },
  { where: "components/protocol/liquity/sp-deposit-page.tsx", row: "S86", ids: { liquity: 1 } },
  { where: "components/protocol/liquity/sp-event-card.tsx", row: "S104", ids: { liquity: 1 } },
  {
    where: "components/protocol/liquity/sp-event-card.tsx",
    row: "S129",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1, liquity: 1 },
  },
  {
    where: "components/protocol/liquity/sp-event-card.tsx",
    row: "S132",
    ids: { asymmetry: 1, basedollar: 1, ebisu: 1, liquity: 1 },
  },
  { where: "components/protocol/liquity/v1-sp-deposit-card.tsx", row: "S52", ids: { "liquity-v1": 2 } },
  { where: "components/protocol/liquity/v1-sp-deposit-card.tsx", row: "S57", ids: { "liquity-v1": 1 } },
  { where: "components/protocol/liquity/v1-sp-event-card.tsx", row: "S129", ids: { "liquity-v1": 1 } },
  { where: "components/protocol/liquity/v1-sp-event-card.tsx", row: "S132", ids: { "liquity-v1": 1 } },
  { where: "components/protocol/liquity/v1-staking-card.tsx", row: "S52", ids: { "liquity-v1": 2 } },
  { where: "components/protocol/liquity/v1-staking-card.tsx", row: "S57", ids: { "liquity-v1": 1 } },
  { where: "components/protocol/liquity/v1-staking-event-card.tsx", row: "S129", ids: { "liquity-v1": 1 } },
  { where: "components/protocol/liquity/v1-staking-event-card.tsx", row: "S132", ids: { "liquity-v1": 1 } },
  { where: "components/protocol/maple/maple-custody-card.tsx", row: "S52", ids: { maple: 1 } },
  { where: "components/protocol/maple/maple-custody-card.tsx", row: "S57", ids: { maple: 1 } },
  {
    where: "components/protocol/morpho-base/position-section.tsx",
    row: "S52",
    ids: { "morpho-arbitrum": 2, "morpho-base": 2 },
  },
  { where: "components/protocol/morpho/morpho-market-position-page.tsx", row: "S57", ids: { "morpho-arbitrum": 2 } },
  { where: "components/protocol/spark/spark-event-card.tsx", row: "S129", ids: { spark: 2 } },
  { where: "components/shared/config-change-timeline.tsx", row: "S104", ids: { "aave-v4": 1, "aave-v4-base": 1 } },
  {
    where: "components/shared/config-change-timeline.tsx",
    row: "S129",
    ids: { "aave-v3-arbitrum": 1, "aave-v3-base": 1, seamless: 1, spark: 1 },
  },
  {
    where: "components/shared/config-change-timeline.tsx",
    row: "S132",
    ids: {
      "aave-v3": 1,
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      "aave-v4": 1,
      "aave-v4-base": 1,
      seamless: 1,
      spark: 1,
    },
  },
  {
    where: "components/shared/ctoken-event-ledger.tsx",
    row: "S129",
    ids: { "compound-v2": 1, dolomite: 1, moonwell: 1, "moonwell-base": 1 },
  },
  {
    where: "components/shared/flow-moment-card.tsx",
    row: "S129",
    ids: {
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      asymmetry: 1,
      basedollar: 1,
      compound: 1,
      "compound-base": 1,
      "compound-v2": 1,
      "compound-v3-arbitrum": 1,
      dolomite: 1,
      ebisu: 1,
      fluid: 1,
      fx: 1,
      liquity: 1,
      "liquity-v1": 1,
      llamalend: 1,
      makerdao: 1,
      maple: 1,
      moonwell: 1,
      "moonwell-base": 1,
      "morpho-arbitrum": 1,
      seamless: 1,
      spark: 1,
    },
  },
  {
    where: "components/shared/flow-moment-card.tsx",
    row: "S132",
    ids: {
      "aave-v3": 1,
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      "aave-v4": 1,
      "aave-v4-base": 1,
      alchemix: 1,
      "alchemix-base": 1,
      asymmetry: 1,
      basedollar: 1,
      compound: 1,
      "compound-base": 1,
      "compound-v2": 1,
      "compound-v3-arbitrum": 1,
      dolomite: 1,
      ebisu: 1,
      fluid: 1,
      fx: 1,
      "lido-lend": 1,
      liquity: 1,
      "liquity-v1": 1,
      llamalend: 1,
      makerdao: 1,
      maple: 1,
      moonwell: 1,
      "moonwell-base": 1,
      morpho: 1,
      "morpho-arbitrum": 1,
      "morpho-base": 1,
      seamless: 1,
      "sky-savings": 1,
      spark: 1,
      yearn: 1,
    },
  },
  {
    where: "components/shared/timeline-boundary-card.tsx",
    row: "S129",
    ids: {
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      asymmetry: 1,
      basedollar: 1,
      compound: 1,
      "compound-base": 1,
      "compound-v2": 1,
      "compound-v3-arbitrum": 1,
      dolomite: 1,
      ebisu: 1,
      fluid: 1,
      fx: 1,
      liquity: 1,
      "liquity-v1": 1,
      llamalend: 1,
      makerdao: 1,
      maple: 1,
      moonwell: 1,
      "moonwell-base": 1,
      "morpho-arbitrum": 1,
      seamless: 1,
      spark: 1,
    },
  },
  {
    where: "components/shared/timeline-boundary-card.tsx",
    row: "S132",
    ids: {
      "aave-v3": 1,
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      "aave-v4": 1,
      "aave-v4-base": 1,
      alchemix: 1,
      "alchemix-base": 1,
      asymmetry: 1,
      basedollar: 1,
      compound: 1,
      "compound-base": 1,
      "compound-v2": 1,
      "compound-v3-arbitrum": 1,
      dolomite: 1,
      ebisu: 1,
      fluid: 1,
      fx: 1,
      "lido-lend": 1,
      liquity: 1,
      "liquity-v1": 1,
      llamalend: 1,
      makerdao: 1,
      maple: 1,
      moonwell: 1,
      "moonwell-base": 1,
      morpho: 1,
      "morpho-arbitrum": 1,
      "morpho-base": 1,
      seamless: 1,
      "sky-savings": 1,
      spark: 1,
      yearn: 1,
    },
  },
  {
    where: "components/shared/timeline-run-card.tsx",
    row: "S129",
    ids: {
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      asymmetry: 1,
      basedollar: 1,
      compound: 1,
      "compound-base": 1,
      "compound-v2": 1,
      "compound-v3-arbitrum": 1,
      dolomite: 1,
      ebisu: 1,
      fluid: 1,
      fx: 1,
      liquity: 1,
      "liquity-v1": 1,
      llamalend: 1,
      makerdao: 1,
      maple: 1,
      moonwell: 1,
      "moonwell-base": 1,
      "morpho-arbitrum": 1,
      seamless: 1,
      spark: 1,
    },
  },
  {
    where: "components/shared/timeline-run-card.tsx",
    row: "S132",
    ids: {
      "aave-v3": 1,
      "aave-v3-arbitrum": 1,
      "aave-v3-base": 1,
      "aave-v4": 1,
      "aave-v4-base": 1,
      alchemix: 1,
      "alchemix-base": 1,
      asymmetry: 1,
      basedollar: 1,
      compound: 1,
      "compound-base": 1,
      "compound-v2": 1,
      "compound-v3-arbitrum": 1,
      cow: 1,
      dolomite: 1,
      ebisu: 1,
      fluid: 1,
      fx: 1,
      "lido-lend": 1,
      liquity: 1,
      "liquity-v1": 1,
      llamalend: 1,
      makerdao: 1,
      maple: 1,
      moonwell: 1,
      "moonwell-base": 1,
      morpho: 1,
      "morpho-arbitrum": 1,
      "morpho-base": 1,
      seamless: 1,
      "sky-savings": 1,
      spark: 1,
      yearn: 1,
    },
  },
  {
    where: "components/vaults/vault-card.tsx",
    row: "S57",
    ids: { "ipor-fusion": 1, "ipor-fusion-arbitrum": 1, "ipor-fusion-base": 1, maple: 1 },
  },
];
const CONFLICT_ENTRIES = CONFLICTS.flatMap(({ where, row, ids }) =>
  Object.entries(ids).map(([id, count]) => ({ id, row, where, count })),
);

const errors = [];
const optOuts = [];

// Every source file, the explorers each serves (by the import graph from the
// roster's routes), and the opt-outs in each.
const sourceFiles = (dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && /\.tsx?$/.test(d.name))
    .map((d) => relative(ROOT, join(d.parentPath, d.name)));
const sources = new Map(
  ["app", "components", "content", "hooks", "lib"]
    .flatMap(sourceFiles)
    .map((f) => [f, readFileSync(join(ROOT, f), "utf8")]),
);
const byFile = explorersByFile(sources, Object.fromEntries(PROTOCOLS.map((p) => [p.href, p.id])));
for (const [f, src] of sources) {
  if (!src.includes("standard:")) continue;
  const { found, unread } = readOptOuts(src);
  for (const line of unread)
    errors.push(
      `${f}:${line}: a standard: "S<n>" outside a { off: "<reason>", standard: "S<n>" } literal: write the opt-out as one object literal, off first, both string literals.`,
    );
  if (!found.length) continue;
  const ids = idsForFile(f, byFile);
  if (ids == null) {
    errors.push(
      `${f} switches a feature off and no explorer's route imports it: add it to NO_EXPLORER (scripts/lib/standard-places.mjs) if its pages belong to no explorer.`,
    );
    continue;
  }
  for (const o of found) optOuts.push({ where: `${f}:${o.line}`, ids, row: o.row, reason: o.reason });
}

const { standing } = checkOptOuts({
  optOuts,
  manifest: STANDARD,
  rowIds: Object.keys(STANDARD_ROWS),
  conflicts: CONFLICT_ENTRIES,
});

errors.push(
  ...checkStandard({
    docRows: docRows.map((r) => r.id),
    rowIds: Object.keys(STANDARD_ROWS),
    manifest: STANDARD,
    rosterIds: PROTOCOLS.map((p) => p.id),
    onSiteIds: PROTOCOLS.filter((p) => !p.unlaunched).map((p) => p.id),
    optOuts,
    conflicts: CONFLICT_ENTRIES,
  }),
);

const counts = countEntries(STANDARD);
console.log(
  `standard: ${Object.keys(STANDARD).length} explorers × ${docRows.length} rows; ${counts.true} true, ${counts.na} na, ${counts.gap} gap, ${counts.unchecked} unchecked; ${optOuts.length} opt-outs read`,
);
if (standing.length) {
  console.log(`standard: ${standing.length} opt-outs of a row marked true stand as findings (CONFLICTS):`);
  for (const c of standing) console.log(`  - ${c}`);
}
if (errors.length) {
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.error(`check:standard: ${errors.length} failure${errors.length === 1 ? "" : "s"}.`);
  process.exit(1);
}
