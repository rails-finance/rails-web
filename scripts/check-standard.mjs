#!/usr/bin/env node
// check:standard — the manifest of the Liquity V2 standard (lib/shared/standard.ts,
// rails-ops ui-jobs 1005) against the reference, the roster and the code.
//
// It fails when an explorer on the site has no entries, when an explorer lacks
// an entry for an S row, when an `na` or `gap` has an empty reason, when the S
// rows of the manifest and of the reference differ, and when an explorer's code
// switches off a feature its manifest marks `true` (ADAPTERS and SITES below).
//
// Run it as:
//
//   npm run check:standard                    check
//   npm run check:standard -- --write-rows    regenerate lib/shared/standard-rows.ts
//
// REFERENCE sets the path of the reference doc the S rows are read from; it
// defaults to ../rails-ops/reference/liquity-v2-standard.md.
//
// Opt-outs the check reads: an adapter's `eventMarkdown: { missing }` (S140,
// S155, S156), and on the files in SITES `exports: null` (S57), `learnMore: null`
// (S52) and `ledgers: { none }` (S129). Not yet checkable, because the
// family switches them off by leaving a prop unset and nothing here ties a call
// site to an explorer: `walletSearch` (S11), `size` (S95), `spineKey` (S114,
// S219), `loadOlder` (S108, S109), `sameBlock` (S104), `againstHolding` (S86),
// `closing` (S68), `readStatus` (S53) and `liveWindow` (S106); also the
// `exports`, `learnMore` and `ledgers` opt-outs on files outside SITES (shared
// run, boundary and moment cards, market and product pages, the Polaris,
// Liquity V1 pool and off-site cards). CoW's account card is read for `learnMore` and `ledgers` only: it
// sets `exports: null` and draws its exports in its menu's leading rows. ui-jobs 1006 makes each opt-out a
// typed `{ off, standard }`, which this check can then read wherever it stands.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { checkStandard, countEntries, parseReferenceRows, rowsModule } from "./lib/standard-check.mjs";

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

const UNISWAP_CARD = [
  "uniswap-v3",
  "uniswap-v4",
  "uniswap-v3-base",
  "uniswap-v3-arbitrum",
  "uniswap-v4-arbitrum",
  "pancakeswap-v3-base",
  "pancakeswap-v3-arbitrum",
];
const ALCHEMIX = ["alchemix", "alchemix-base"];
const EULER = ["euler-v2-arbitrum", "euler-v2-base"];
const BALANCER = ["balancer-v3", "balancer-v3-arbitrum"];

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

// A family's position card or event card and the explorers that draw it.
const SITES = {
  "components/protocol/uniswap/uniswap-position-card.tsx": UNISWAP_CARD,
  "components/protocol/aerodrome/aerodrome-position-card.tsx": ["aerodrome"],
  "components/protocol/lido/lido-stake-card.tsx": ["lido"],
  "components/protocol/pendle/pendle-position-card.tsx": ["pendle"],
  "components/protocol/pendle/pendle-event-card.tsx": ["pendle"],
  "components/protocol/sky-savings/sky-savings-position-card.tsx": ["sky-savings"],
  "components/protocol/sky-savings/sky-savings-event-card.tsx": ["sky-savings"],
  "components/protocol/euler/euler-position-card.tsx": EULER,
  "components/protocol/balancer/balancer-position-card.tsx": BALANCER,
  "components/protocol/fluid-base/fluid-base-position-card.tsx": ["fluid-base"],
  "components/protocol/alchemix/alchemist-position-view.tsx": ALCHEMIX,
  "components/protocol/alchemix/v2-position-view.tsx": ALCHEMIX,
  "components/protocol/alchemix/transmuter-position-view.tsx": ALCHEMIX,
  "components/protocol/alchemix/alchemix-event-card.tsx": ALCHEMIX,
  "components/protocol/alchemix/v2-event-card.tsx": ALCHEMIX,
  "components/protocol/alchemix/transmuter-event-card.tsx": ALCHEMIX,
  "components/protocol/lido-lend/lido-lend-event-card.tsx": ["lido-lend"],
  "components/protocol/aave-v4/aave-v4-event-card.tsx": ["aave-v4", "aave-v4-base"],
  "components/protocol/cow/cow-account-card.tsx": { ids: ["cow"], props: ["learnMore: null", "ledgers: { none }"] },
  "components/protocol/cow/cow-trade-card.tsx": ["cow"],
  // Liquity V2's deposit and redeemer cards: their exports only (row 4.1); the
  // learn-more "?" S52 names is the Trove card's.
  "components/protocol/liquity/sp-deposit-card.tsx": { ids: ["liquity"], props: ["exports: null"] },
  "components/protocol/liquity/redeemer-card.tsx": { ids: ["liquity"], props: ["exports: null"] },
  "components/vaults/vault-holding-plain-card.tsx": ["yearn", "aave-v3", "morpho", "morpho-base"],
  "components/vaults/vault-timeline-row.tsx": ["yearn", "aave-v3", "morpho", "morpho-base"],
};
// pendle-event-card's `learnMore: null` is the event card's (row 11.7), so S52
// is read on position cards only.
const PROPS = [
  { prop: "exports: null", re: /\bexports:\s*null\b/, rows: ["S57"] },
  { prop: "learnMore: null", re: /\blearnMore:\s*null\b/, rows: ["S52"], skip: /-event-card\.tsx$/ },
  { prop: "ledgers: { none }", re: /\bledgers:\s*\{\s*none\b/, rows: ["S129"] },
];

const errors = [];
const optOuts = [];

const adapterFiles = readdirSync(join(ROOT, "lib"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(ROOT, "lib", d.name, "explorer.ts")))
  .map((d) => `lib/${d.name}/explorer.ts`);
for (const f of adapterFiles) {
  const src = readFileSync(join(ROOT, f), "utf8");
  if (!/\beventMarkdown:/.test(src)) continue;
  if (!ADAPTERS[f]) {
    errors.push(
      `${f} is an adapter with no explorers in ADAPTERS (scripts/check-standard.mjs): name the roster ids it serves.`,
    );
    continue;
  }
  if (/\beventMarkdown:\s*\{\s*missing\b/.test(src)) {
    optOuts.push({ where: f, prop: "eventMarkdown: { missing }", ids: ADAPTERS[f], rows: ["S140", "S155", "S156"] });
  }
}
for (const f of Object.keys(ADAPTERS))
  if (!adapterFiles.includes(f))
    errors.push(`ADAPTERS names ${f}, which is gone: remove it from ADAPTERS in scripts/check-standard.mjs.`);

for (const [f, site] of Object.entries(SITES)) {
  const ids = Array.isArray(site) ? site : site.ids;
  const path = join(ROOT, f);
  if (!existsSync(path)) {
    errors.push(`SITES names ${f}, which is gone: remove it from SITES in scripts/check-standard.mjs.`);
    continue;
  }
  const src = readFileSync(path, "utf8");
  for (const p of PROPS) {
    if (p.skip?.test(f) || (site.props && !site.props.includes(p.prop))) continue;
    if (p.re.test(src)) optOuts.push({ where: f, prop: p.prop, ids, rows: p.rows });
  }
}

errors.push(
  ...checkStandard({
    docRows: docRows.map((r) => r.id),
    rowIds: Object.keys(STANDARD_ROWS),
    manifest: STANDARD,
    rosterIds: PROTOCOLS.map((p) => p.id),
    onSiteIds: PROTOCOLS.filter((p) => !p.unlaunched).map((p) => p.id),
    optOuts,
  }),
);

const counts = countEntries(STANDARD);
console.log(
  `standard: ${Object.keys(STANDARD).length} explorers × ${docRows.length} rows; ${counts.true} true, ${counts.na} na, ${counts.gap} gap, ${counts.unchecked} unchecked; ${optOuts.length} opt-outs read`,
);
if (errors.length) {
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.error(`check:standard: ${errors.length} failure${errors.length === 1 ? "" : "s"}.`);
  process.exit(1);
}
