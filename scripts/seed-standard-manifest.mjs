#!/usr/bin/env node
// One-time seed of lib/shared/standard.ts, the manifest of the Liquity V2
// standard per explorer (rails-ops ui-jobs 1005). Run: npx tsx scripts/seed-standard-manifest.mjs
//
// It reads rails-ops `TO-DO-liquity-v2-standard.md` (the checklist) and
// `reference/liquity-v2-standard.md` (the S rows) as of commit 564b8888 and
// writes one entry per explorer per S row. It refuses to overwrite an existing
// manifest: after the seed the manifest is edited by hand, an entry flipped in
// the change that builds or rules on its feature, and `check:standard` guards it.
//
// Where the entries come from, in order of precedence:
//   gap        a checklist row names the explorer as missing the feature:
//              `{ gap: "standard <row>" }`. Section 3 rows reach an explorer
//              through its family section's "→ 3.n" lines; rows 4 to 12 through
//              the explorers named in TARGETS below.
//   na         the checklist or the reference rules the row out for the
//              explorer (tier D's loan rows, Euler's history rows, the adopted
//              rows' stated n/a lists).
//   true       Liquity V2 on S1 to S226 where no row names it, and an explorer
//              a checklist row names as building an adopted feature (TRUE).
//   unchecked  everything else: `{ gap: "unchecked" }`.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PROTOCOLS } from "../lib/shared/protocols.ts";
import { parseReferenceRows } from "./lib/standard-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OPS = resolve(process.env.OPS ?? join(ROOT, "..", "rails-ops"));
const OUT = join(ROOT, "lib", "shared", "standard.ts");

if (existsSync(OUT)) {
  console.error(`${OUT} exists; the seed runs once. Edit the manifest by hand.`);
  process.exit(1);
}

const checklist = readFileSync(join(OPS, "TO-DO-liquity-v2-standard.md"), "utf8").split("\n");
const rows = parseReferenceRows(readFileSync(join(OPS, "reference", "liquity-v2-standard.md"), "utf8"));
const ALL_S = rows.map((r) => r.id);
const sNum = (s) => Number(s.slice(1));

// Explorers off the site that the checklist keeps rows for (decision 0076's
// set-aside explorers, and those to launch this phase).
const HELD = [
  "ebisu",
  "asymmetry",
  "basedollar",
  "seamless",
  "moonwell",
  "alchemix-base",
  "fluid-base",
  "euler-v2-base",
  "lido",
  "ipor-fusion",
  "ipor-fusion-base",
  "ipor-fusion-arbitrum",
  "uniswap-v3-arbitrum",
  "uniswap-v4-arbitrum",
  "pancakeswap-v3-arbitrum",
];
const IDS = PROTOCOLS.filter((p) => !p.unlaunched || HELD.includes(p.id)).map((p) => p.id);
for (const h of HELD) if (!IDS.includes(h)) throw new Error(`HELD id ${h} is not on the roster`);

const UNISWAP = [
  "uniswap-v3",
  "uniswap-v4",
  "uniswap-v3-base",
  "uniswap-v3-arbitrum",
  "uniswap-v4-arbitrum",
  "pancakeswap-v3-base",
  "pancakeswap-v3-arbitrum",
  "aerodrome",
];
const BALANCER = ["balancer-v3", "balancer-v3-arbitrum"];
const FORKS = ["ebisu", "asymmetry", "basedollar"];
const IPOR = ["ipor-fusion", "ipor-fusion-base", "ipor-fusion-arbitrum"];
const EULER = ["euler-v2-arbitrum", "euler-v2-base"];
const ALCHEMIX = ["alchemix", "alchemix-base"];
const AAVE_V3_POOLS = ["aave-v3", "aave-v3-base", "aave-v3-arbitrum"];
const COMPOUND_V3 = ["compound", "compound-base", "compound-v3-arbitrum"];
const MORPHO = ["morpho", "morpho-base", "morpho-arbitrum"];
// Tier D (checklist section 1): no loan, so no `lending` rows.
const TIER_D = [...UNISWAP, ...BALANCER, "cow", "pendle", "yearn", "sky-savings", ...IPOR, "lido"];

/** S list from "S41, S42" / "S70 to S146" / "S41 to S45". */
function sList(text) {
  const out = [];
  for (const m of text.matchAll(/S(\d+)(?: to S(\d+))?/g)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = a; n <= b; n++) out.push(`S${n}`);
  }
  return out;
}

// ── the manifest under construction ──────────────────────────────────────────
const RANK = { unchecked: 0, true: 1, na: 2, gap: 3 };
const m = Object.fromEntries(IDS.map((id) => [id, Object.fromEntries(ALL_S.map((s) => [s, { k: "unchecked" }]))]));
function set(ids, ss, k, reason) {
  for (const id of ids) {
    if (!m[id]) continue;
    for (const s of ss) {
      if (!m[id][s]) throw new Error(`${s} is not an S row`);
      const cur = m[id][s];
      if (RANK[k] > RANK[cur.k]) m[id][s] = { k, reason };
    }
  }
}
const range = (a, b) => ALL_S.filter((s) => sNum(s) >= a && sNum(s) <= b);
const others = (keep) => IDS.filter((id) => !keep.includes(id));

// ── true ─────────────────────────────────────────────────────────────────────
// Liquity V2: S1 to S226 are drawn from it.
set(["liquity"], range(1, 226), "true");
// Adopted features a checklist row names an explorer as building, whole.
const TRUE = {
  S227: [...AAVE_V3_POOLS, "cow", "compound-v2", "dolomite", "fluid", "fx"],
  S228: ["aave-v3", "spark", "makerdao", "sky-savings"],
  S229: [
    ...AAVE_V3_POOLS,
    "spark",
    ...COMPOUND_V3,
    "compound-v2",
    "moonwell-base",
    "morpho",
    "morpho-base",
    "makerdao",
    "maple",
  ],
  S230: ["aave-v3-base", "aave-v3-arbitrum", "pendle"],
  S231: ["aave-v3", "spark"],
  S233: [
    ...AAVE_V3_POOLS,
    "spark",
    "compound-v2",
    "moonwell-base",
    ...MORPHO,
    "llamalend",
    "fluid",
    "dolomite",
    "liquity-v1",
    ...FORKS,
  ],
  S234: COMPOUND_V3,
  S235: ["fx", "yearn", "sky-savings"],
  S236: [...COMPOUND_V3, "sky-savings"],
  S237: [
    ...AAVE_V3_POOLS,
    "spark",
    ...COMPOUND_V3,
    "compound-v2",
    "moonwell-base",
    ...MORPHO,
    "lido-lend",
    "makerdao",
    "fluid",
    "liquity-v1",
  ],
  S239: ["sky-savings"],
  S240: [
    "aave-v3",
    "spark",
    "compound",
    "compound-v2",
    "morpho",
    "makerdao",
    "llamalend",
    "fx",
    "fluid",
    "dolomite",
    "maple",
    "liquity-v1",
  ],
  S241: MORPHO,
  S242: ["compound-v2", "seamless"],
  S243: AAVE_V3_POOLS,
  S244: ["aave-v4"],
  S245: ["aave-v3", "spark", "compound", "compound-v2", "maple"],
  S246: ["liquity"],
  S248: [
    ...AAVE_V3_POOLS,
    "spark",
    "aave-v4",
    "aave-v4-base",
    ...COMPOUND_V3,
    "compound-v2",
    "moonwell-base",
    ...MORPHO,
    "lido-lend",
    "makerdao",
    "llamalend",
    "fx",
    "fluid",
    "maple",
    "pendle",
    "yearn",
    ...IPOR,
  ],
  S249: [
    "compound-base",
    "compound-v3-arbitrum",
    "morpho-base",
    "morpho-arbitrum",
    ...EULER,
    "pendle",
    "fluid-base",
    ...UNISWAP,
    ...BALANCER,
  ],
  S250: ["sky-savings", ...AAVE_V3_POOLS, "spark", "aave-v4"],
  S252: IPOR,
  S253: ["fluid", "fx", "aerodrome"],
  S254: ["liquity", ...FORKS],
  S255: ["liquity-v1"],
};
for (const [s, ids] of Object.entries(TRUE)) set(ids, [s], "true");

// ── na ───────────────────────────────────────────────────────────────────────
const lendingRows = rows.filter((r) => /^`lending`/.test(r.applies)).map((r) => r.id);
set(TIER_D, lendingRows, "na", "The position holds no loan, so it has no health or liquidation rows.");
set(EULER, range(70, 135), "na", "Euler draws no per-account history.");
const NA = [
  [
    ["S228"],
    ["liquity-v1", ...ALCHEMIX, "maple", "yearn", ...IPOR, "pendle", ...UNISWAP, ...BALANCER, "cow", "lido"],
    "No rate the owner does not set moves under the position.",
  ],
  [
    ["S231"],
    others([...AAVE_V3_POOLS, "spark", "seamless"]),
    "E-mode is the Aave V3 family's; no other account setting is ruled its analogue yet.",
  ],
  [["S234"], [...MORPHO, "makerdao"], "The protocol has no view that states the position's verdict."],
  [
    ["S236"],
    ["liquity-v1", ...ALCHEMIX, ...UNISWAP, ...BALANCER, "cow", "pendle"],
    "Nothing accrues on the position between events.",
  ],
  [["S239"], ["liquity", "liquity-v1", ...MORPHO], "The settings that bear on the position are immutable."],
  [["S242"], ["liquity", "liquity-v1", ...FORKS], "Prices come from live PriceFeeds only."],
  [["S248"], ["liquity-v1", "sky-savings", "lido"], "The protocol is one market."],
  [["S248"], ["cow"], "CoW has no markets."],
  [
    ["S249"],
    [...AAVE_V3_POOLS, "seamless", "spark", "compound-v2", "moonwell", "moonwell-base", "sky-savings", "cow"],
    "A wallet holds one position in this explorer.",
  ],
  [["S250"], ["liquity", "liquity-v1"], "The protocol's settings are immutable."],
  [["S252"], others([...IPOR, "yearn", "morpho", "morpho-base", "aave-v3"]), "The explorer has no vault pages."],
  [["S255"], others(["liquity", "liquity-v1"]), "Redemption outcomes of this kind are Liquity V2's and V1's only."],
];
for (const [ss, ids, why] of NA) set(ids, ss, "na", why);

// ── gaps from the checklist rows ─────────────────────────────────────────────
// Section number → its explorers and the names its "→" lines use.
const SECTIONS = {
  5: { ids: [...FORKS, "liquity-v1"], alias: { forks: FORKS, "liquity-v1": ["liquity-v1"] } },
  6: {
    ids: [...AAVE_V3_POOLS, "spark", "seamless", "aave-v4", "aave-v4-base"],
    alias: { "all but aave-v4": [...AAVE_V3_POOLS, "spark", "seamless", "aave-v4-base"] },
  },
  7: {
    ids: [...COMPOUND_V3, "compound-v2", "moonwell", "moonwell-base"],
    alias: { "Compound V3": COMPOUND_V3 },
  },
  8: { ids: [...MORPHO, "lido-lend"], alias: {} },
  9: {
    ids: ["makerdao", "llamalend", "fx", "fluid", "fluid-base"],
    alias: { "Ethereum explorers": ["makerdao", "llamalend", "fx", "fluid"] },
  },
  10: { ids: ["dolomite", "maple", ...ALCHEMIX, ...EULER], alias: { alchemix: ALCHEMIX, euler: EULER } },
  11: { ids: ["sky-savings", "yearn", "pendle", ...IPOR], alias: { "ipor-fusion": IPOR } },
  12: {
    ids: ["cow", ...UNISWAP, ...BALANCER, "lido"],
    alias: {
      "Uniswap family except aerodrome": UNISWAP.filter((id) => id !== "aerodrome"),
      "Uniswap family": UNISWAP,
      balancer: BALANCER,
    },
  },
};
// Rows 4 to 12: which explorers each family row names.
const TARGETS = {
  4.1: ["liquity"],
  4.2: ["liquity"],
  4.3: ["liquity"],
  4.4: ["liquity"],
  4.6: ["liquity"],
  4.7: ["liquity", ...FORKS],
  4.8: ["liquity"],
  4.9: ["liquity"],
  "4.10": ["liquity"],
  4.11: ["liquity"],
  ...Object.fromEntries(["5.1", "5.2", "5.3", "5.4", "5.5", "5.6", "5.7", "5.8"].map((r) => [r, FORKS])),
  ...Object.fromEntries(
    ["5.9", "5.10", "5.11", "5.12", "5.13", "5.14", "5.15", "5.16"].map((r) => [r, ["liquity-v1"]]),
  ),
  6.1: ["aave-v3-arbitrum"],
  6.2: ["seamless"],
  6.3: ["spark"],
  6.4: ["aave-v4"],
  6.5: ["aave-v4-base"],
  6.6: ["aave-v3-base", "aave-v3-arbitrum"],
  7.1: ["compound"],
  7.2: ["moonwell"],
  8.1: ["morpho-base", "morpho-arbitrum"],
  8.2: ["lido-lend"],
  8.3: ["lido-lend"],
  8.4: ["lido-lend"],
  8.5: ["lido-lend"],
  9.1: ["makerdao"],
  9.2: ["llamalend"],
  9.3: ["fx"],
  9.4: ["fluid"],
  9.6: ["fluid-base"],
  10.1: ALCHEMIX,
  10.2: ALCHEMIX,
  11.1: ["sky-savings", "yearn"],
  11.2: ["yearn", ...IPOR],
  11.3: ["yearn"],
  11.4: ["yearn", ...IPOR],
  11.5: ["yearn"],
  11.6: ["pendle"],
  11.7: ["pendle"],
  11.8: ["pendle"],
  11.9: ["pendle"],
  "11.10": IPOR,
  11.11: ["yearn"],
  12.1: ["cow"],
  12.2: ["cow"],
  12.3: ["cow"],
  12.4: ["cow"],
  12.5: ["uniswap-v3-base", "pancakeswap-v3-base"],
  12.6: UNISWAP,
  12.7: BALANCER,
  12.8: BALANCER,
  12.9: BALANCER,
};
// Liquity V2's rows that cite anatomy codes in place of S numbers.
const ROW_S = { 4.3: ["S228"], 4.6: ["S227"], 4.4: ["S253"] };

function resolveTargets(section, text) {
  const { ids, alias } = SECTIONS[section];
  if (!text) return ids;
  const keys = [...Object.keys(alias), ...ids].sort((a, b) => b.length - a.length);
  const out = new Set();
  for (const raw of text.split(/,\s*|\s+and\s+/)) {
    const tok = raw.trim();
    if (!tok) continue;
    const key = keys.find((k) => tok === k || tok.startsWith(`${k} `));
    if (!key) throw new Error(`section ${section}: no explorer for "${tok}" in "${text}"`);
    for (const id of alias[key] ?? [key]) out.add(id);
  }
  return [...out];
}

let section = 0;
const usedTargets = new Set();
for (const line of checklist) {
  const sec = line.match(/^## (\d+)\. /);
  if (sec) section = Number(sec[1]);
  const arrow = line.match(/^- → (3\.\d+) [^(]*\(([^)]*)\)(?::\s*(.*))?$/);
  if (arrow && SECTIONS[section]) {
    set(resolveTargets(section, arrow[3]), sList(arrow[2]), "gap", `standard ${arrow[1]}`);
    continue;
  }
  const row = line.match(/^### (\d+\.\d+) (.*)$/);
  if (row && section >= 4 && section <= 12) {
    const id = row[1];
    const targets = TARGETS[id];
    const heading = row[2].replace(/\s+@\w+.*$/, "");
    const paren = heading.match(/\(([^)]*S\d+[^)]*)\)\s*$/);
    const ss = ROW_S[id] ?? (paren ? sList(paren[1]) : []);
    if (!targets) {
      if (ss.length) throw new Error(`row ${id} cites S rows and has no TARGETS entry`);
      continue;
    }
    usedTargets.add(id);
    set(targets, ss, "gap", `standard ${id}`);
  }
}
for (const id of Object.keys(TARGETS))
  if (!usedTargets.has(id)) throw new Error(`TARGETS row ${id} not in the checklist`);

// Liquity V2's shared rows (section 4's closing paragraph).
const LIQUITY_SHARED = {
  3.4: ["S114", "S219"],
  3.54: ["S229"],
  3.55: ["S230"],
  3.56: ["S232"],
  3.57: ["S233"],
  3.58: ["S235"],
  3.59: ["S236"],
  "3.60": ["S237"],
  3.61: ["S240"],
  3.62: ["S241"],
  3.64: ["S243"],
  3.65: ["S244"],
  3.66: ["S245"],
  3.68: ["S247"],
  3.69: ["S248"],
  "3.70": ["S249"],
  3.72: ["S251"],
};
for (const [r, ss] of Object.entries(LIQUITY_SHARED)) set(["liquity"], ss, "gap", `standard ${r}`);

// ── write ────────────────────────────────────────────────────────────────────
const counts = { true: 0, na: 0, gap: 0, unchecked: 0 };
const lit = (e) => {
  counts[e.k]++;
  if (e.k === "true") return "true";
  if (e.k === "unchecked") return '{ gap: "unchecked" }';
  return `{ ${e.k}: ${JSON.stringify(e.reason)} }`;
};
const body = IDS.map(
  (id) => `  ${JSON.stringify(id)}: {\n${ALL_S.map((s) => `    ${s}: ${lit(m[id][s])},`).join("\n")}\n  },`,
).join("\n");

const header = `/**
 * The Liquity V2 standard per explorer (rails-ops ui-jobs 1005): for every
 * roster id and every S row of rails-ops \`reference/liquity-v2-standard.md\`,
 * one entry.
 *   \`true\`             the explorer has the feature, built as Liquity V2 builds it.
 *   \`{ na: reason }\`   the feature does not apply to the explorer.
 *   \`{ gap: row }\`     the feature is missing; \`row\` names the checklist row
 *                      ("standard 3.60") or build item ("ui-jobs 1006") that
 *                      carries it, or "unchecked" where no row has read it yet.
 *
 * Data only. Seeded once from the rails-ops checklist \`TO-DO-liquity-v2-standard.md\`
 * (scripts/seed-standard-manifest.mjs); edited by hand since. The change that
 * builds a feature, or rules it out, flips its entries here. A new S row in the
 * reference starts as a \`{ gap }\` on every explorer. \`npm run check:standard\`
 * holds the manifest to the reference, to the roster and to the adapters' opt-outs.
 */

import type { StandardRow } from "./standard-rows";

export type StandardEntry = true | { na: string } | { gap: string };

export const STANDARD: Record<string, Record<StandardRow, StandardEntry>> = {
${body}
};
`;
writeFileSync(OUT, header);
spawnSync("npx", ["prettier", "--write", OUT], { stdio: "inherit", cwd: ROOT });
console.log(`seeded ${IDS.length} explorers × ${ALL_S.length} rows`, counts);
