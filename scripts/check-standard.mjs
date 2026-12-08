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
// ui-jobs 1006) in app/, components/, hooks/ and lib/, ties the file to the
// explorers it serves (ADAPTERS below, PLACES in scripts/lib/standard-places.mjs,
// or the roster's routes), and fails where the cited S row does not exist,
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
import { PLACES, idsForFile } from "./lib/standard-places.mjs";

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

const ALCHEMIX = ["alchemix", "alchemix-base"];

// Each family adapter (lib/<family>/explorer.ts) and the explorers whose pages it serves.
const ADAPTERS = {
  "lib/aave-v3/explorer.ts": ["aave-v3", "aave-v3-base", "aave-v3-arbitrum", "seamless"],
  "lib/aave-v4/explorer.ts": ["aave-v4", "aave-v4-base"],
  "lib/alchemix/explorer.ts": ALCHEMIX,
  "lib/compound/explorer.ts": ["compound", "compound-base", "compound-v3-arbitrum"],
  "lib/compound-v2/explorer.ts": ["compound-v2"],
  "lib/cow/explorer.ts": ["cow"],
  "lib/dolomite/explorer.ts": ["dolomite"],
  "lib/fluid/explorer.ts": ["fluid"],
  "lib/frankencoin/explorer.ts": ["frankencoin"],
  "lib/fx/explorer.ts": ["fx"],
  "lib/lido-lend/explorer.ts": ["lido-lend"],
  "lib/liquity/explorer.ts": ["liquity"],
  "lib/liquity-fork/explorer.ts": ["ebisu", "asymmetry", "basedollar"],
  "lib/liquity-v1/explorer.ts": ["liquity-v1"],
  "lib/llamalend/explorer.ts": ["llamalend"],
  "lib/makerdao/explorer.ts": ["makerdao"],
  "lib/maple/explorer.ts": ["maple"],
  "lib/moonwell/explorer.ts": ["moonwell", "moonwell-base"],
  "lib/morpho/explorer.ts": ["morpho", "morpho-base", "morpho-arbitrum"],
  "lib/polaris/explorer.ts": ["polaris"],
  "lib/pwn/explorer.ts": ["pwn"],
  "lib/sky-savings/explorer.ts": ["sky-savings"],
  "lib/spark/explorer.ts": ["spark"],
  "lib/vaults/explorer.ts": ["yearn", "aave-v3", "morpho", "morpho-base"],
};

// Opt-outs of a row the manifest marks true for an explorer the file serves
// (ui-jobs 1006's findings): each stands until the feature is turned on there
// or the entry is ruled, and the check fails once one no longer occurs.
const CONFLICTS = [
  { id: "liquity-v1", row: "S68", where: "app/(app)/ethereum/liquity-v1/stability-pool/[wallet]/deposit-view.tsx" },
  { id: "liquity-v1", row: "S68", where: "app/(app)/ethereum/liquity-v1/staking/[wallet]/stake-view.tsx" },
  { id: "liquity", row: "S106", where: "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx" },
  { id: "liquity", row: "S86", where: "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx" },
  { id: "liquity", row: "S95", where: "app/(app)/ethereum/liquity-v2/redeemer/[address]/redeemer-view.tsx" },
  { id: "sky-savings", row: "S106", where: "app/(app)/ethereum/sky-savings/[holder]/position-view.tsx" },
  { id: "aave-v3-arbitrum", row: "S129", where: "components/protocol/aave-v3/aave-family-emode-switch-card.tsx" },
  { id: "aave-v3-base", row: "S129", where: "components/protocol/aave-v3/aave-family-emode-switch-card.tsx" },
  { id: "seamless", row: "S129", where: "components/protocol/aave-v3/aave-family-emode-switch-card.tsx" },
  { id: "spark", row: "S129", where: "components/protocol/aave-v3/aave-family-emode-switch-card.tsx" },
  { id: "aave-v3-arbitrum", row: "S129", where: "components/protocol/aave-v3/aave-v3-ct-event-card.tsx" },
  { id: "aave-v3-base", row: "S129", where: "components/protocol/aave-v3/aave-v3-ct-event-card.tsx" },
  { id: "seamless", row: "S129", where: "components/protocol/aave-v3/aave-v3-ct-event-card.tsx" },
  { id: "cow", row: "S132", where: "components/protocol/cow/cow-aave-swap-card.tsx" },
  { id: "cow", row: "S57", where: "components/protocol/cow/cow-account-card.tsx" },
  { id: "dolomite", row: "S129", where: "components/protocol/dolomite/dolomite-event-detail.tsx" },
  { id: "fluid", row: "S129", where: "components/protocol/fluid/fluid-round-trip-card.tsx" },
  { id: "liquity", row: "S104", where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx" },
  { id: "asymmetry", row: "S129", where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx" },
  { id: "basedollar", row: "S129", where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx" },
  { id: "ebisu", row: "S129", where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx" },
  { id: "liquity", row: "S129", where: "components/protocol/liquity-family/coll-surplus-claim-card.tsx" },
  { id: "liquity", row: "S129", where: "components/protocol/liquity/delegate-adjust-run-card.tsx" },
  { id: "liquity", row: "S132", where: "components/protocol/liquity/delegate-adjust-run-card.tsx" },
  { id: "liquity", row: "S52", where: "components/protocol/liquity/redeemer-card.tsx" },
  { id: "liquity", row: "S53", where: "components/protocol/liquity/redeemer-card.tsx" },
  { id: "liquity", row: "S104", where: "components/protocol/liquity/redeemer-event-card.tsx" },
  { id: "liquity", row: "S129", where: "components/protocol/liquity/redeemer-event-card.tsx" },
  { id: "liquity", row: "S132", where: "components/protocol/liquity/redeemer-event-card.tsx" },
  { id: "liquity", row: "S52", where: "components/protocol/liquity/sp-deposit-card.tsx" },
  { id: "liquity", row: "S53", where: "components/protocol/liquity/sp-deposit-card.tsx" },
  { id: "liquity", row: "S68", where: "components/protocol/liquity/sp-deposit-page.tsx" },
  { id: "liquity-v1", row: "S68", where: "components/protocol/liquity/sp-deposit-page.tsx" },
  { id: "liquity", row: "S86", where: "components/protocol/liquity/sp-deposit-page.tsx" },
  { id: "liquity", row: "S104", where: "components/protocol/liquity/sp-event-card.tsx" },
  { id: "liquity", row: "S129", where: "components/protocol/liquity/sp-event-card.tsx" },
  { id: "liquity", row: "S132", where: "components/protocol/liquity/sp-event-card.tsx" },
  { id: "liquity-v1", row: "S52", where: "components/protocol/liquity/v1-sp-deposit-card.tsx" },
  { id: "liquity-v1", row: "S57", where: "components/protocol/liquity/v1-sp-deposit-card.tsx" },
  { id: "liquity-v1", row: "S129", where: "components/protocol/liquity/v1-sp-event-card.tsx" },
  { id: "liquity-v1", row: "S132", where: "components/protocol/liquity/v1-sp-event-card.tsx" },
  { id: "liquity-v1", row: "S52", where: "components/protocol/liquity/v1-staking-card.tsx" },
  { id: "liquity-v1", row: "S57", where: "components/protocol/liquity/v1-staking-card.tsx" },
  { id: "liquity-v1", row: "S129", where: "components/protocol/liquity/v1-staking-event-card.tsx" },
  { id: "liquity-v1", row: "S132", where: "components/protocol/liquity/v1-staking-event-card.tsx" },
  { id: "maple", row: "S52", where: "components/protocol/maple/maple-custody-card.tsx" },
  { id: "maple", row: "S57", where: "components/protocol/maple/maple-custody-card.tsx" },
  { id: "morpho-base", row: "S52", where: "components/protocol/morpho-base/position-section.tsx" },
  { id: "spark", row: "S129", where: "components/protocol/spark/spark-event-card.tsx" },
];

const errors = [];
const optOuts = [];

const adapterFiles = readdirSync(join(ROOT, "lib"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(ROOT, "lib", d.name, "explorer.ts")))
  .map((d) => `lib/${d.name}/explorer.ts`);
for (const f of adapterFiles) {
  const src = readFileSync(join(ROOT, f), "utf8");
  if (/\beventMarkdown:/.test(src) && !ADAPTERS[f])
    errors.push(
      `${f} is an adapter with no explorers in ADAPTERS (scripts/check-standard.mjs): name the roster ids it serves.`,
    );
}
for (const f of Object.keys(ADAPTERS))
  if (!adapterFiles.includes(f))
    errors.push(`ADAPTERS names ${f}, which is gone: remove it from ADAPTERS in scripts/check-standard.mjs.`);

// Each roster entry's route directory, and the opt-outs in every source file.
const ROUTES = Object.fromEntries(PROTOCOLS.map((p) => [`app/(app)${p.href}/`, p.id]));
const sourceFiles = (dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && /\.tsx?$/.test(d.name))
    .map((d) => relative(ROOT, join(d.parentPath, d.name)));
for (const f of ["app", "components", "hooks", "lib"].flatMap(sourceFiles)) {
  const src = readFileSync(join(ROOT, f), "utf8");
  if (!src.includes("standard:")) continue;
  const { found, unread } = readOptOuts(src);
  for (const line of unread)
    errors.push(
      `${f}:${line}: a standard: "S<n>" outside a { off: "<reason>", standard: "S<n>" } literal: write the opt-out as one object literal, off first, both string literals.`,
    );
  if (!found.length) continue;
  const ids = idsForFile(f, { ...PLACES, ...ADAPTERS }, ROUTES);
  if (ids == null) {
    errors.push(
      `${f} switches a feature off and serves no explorer the check knows: add it to PLACES (scripts/lib/standard-places.mjs).`,
    );
    continue;
  }
  for (const o of found) optOuts.push({ where: `${f}:${o.line}`, ids, row: o.row, reason: o.reason });
}

const { standing } = checkOptOuts({
  optOuts,
  manifest: STANDARD,
  rowIds: Object.keys(STANDARD_ROWS),
  conflicts: CONFLICTS,
});

errors.push(
  ...checkStandard({
    docRows: docRows.map((r) => r.id),
    rowIds: Object.keys(STANDARD_ROWS),
    manifest: STANDARD,
    rosterIds: PROTOCOLS.map((p) => p.id),
    onSiteIds: PROTOCOLS.filter((p) => !p.unlaunched).map((p) => p.id),
    optOuts,
    conflicts: CONFLICTS,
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
