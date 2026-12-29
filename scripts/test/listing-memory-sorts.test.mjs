// The listings that sort in the browser (applyListFilter): every sort of each,
// both ways, and a missing figure last (ui-jobs 1318). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/listing-memory-sorts-"));
let m;
try {
  const out = join(dir, "bundle.mjs");
  await esbuild.build({
    stdin: {
      contents: [
        'export { applyListFilter } from "@/lib/shared/list-filter";',
        'export { EBISU_APPLY, EBISU_SORT_OPTIONS } from "@/lib/ebisu/list-filter-dimensions";',
        'export { ASYMMETRY_APPLY, ASYMMETRY_SORT_OPTIONS } from "@/lib/asymmetry/list-filter-dimensions";',
        'export { BASEDOLLAR_APPLY, BASEDOLLAR_SORT_OPTIONS } from "@/lib/basedollar/list-filter-dimensions";',
        'export { PWN_APPLY, PWN_SORT_OPTIONS } from "@/lib/pwn/list-filter-dimensions";',
        'export { ARBITRUM_POSITIONS_APPLY } from "@/components/shared/arbitrum-positions-listing";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    loader: { ".yaml": "text" },
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  m = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const sorted = (apply, rows, sortBy, sortOrder) =>
  m.applyListFilter(rows, [], { q: "", sortBy, sortOrder }, apply).map((r) => r.id);
/** The order each way: `asc` is not always `desc` reversed, since what is missing stays last. */
const both = (apply, rows, sortBy, desc, asc, name) => {
  assert.deepEqual(sorted(apply, rows, sortBy, "desc"), desc, `${name} ${sortBy} desc`);
  assert.deepEqual(sorted(apply, rows, sortBy, "asc"), asc, `${name} ${sortBy} asc`);
};

const trove = (id, collateralType, collateral, collateralUsd, rest = {}) => ({
  id,
  collateralType,
  collateral,
  collateralUsd,
  status: "open",
  debt: Number(id) * 10,
  interestRate: Number(id),
  lastActivityAt: Number(id) * 100,
  ...rest,
});
// A BTC-sized amount beside a dollar-sized one, two branches with no price, an
// emptied open Trove and two ended ones.
const TROVES = [
  trove("1", "sUSDe", 50_000, 60_000),
  trove("2", "WBTC", 2, 190_000),
  trove("3", "weETH", 9, null),
  trove("4", "LBTC", 1, null),
  trove("5", "weETH", 30, null),
  trove("6", "sUSDe", 0, null),
  trove("7", "WBTC", 0, null, { status: "closed" }),
  trove("8", "sUSDe", 0, null, { status: "liquidated" }),
];
const UP = ["1", "2", "3", "4", "5", "6", "7", "8"];
const DOWN = [...UP].reverse();

for (const fam of ["EBISU", "ASYMMETRY"]) {
  test(`${fam}: collateral sorts by its dollars, a Trove with no price after every priced one`, () => {
    const apply = m[`${fam}_APPLY`];
    both(
      apply,
      TROVES,
      "collateral",
      ["2", "1", "6", "5", "3", "4", "7", "8"],
      ["6", "1", "2", "4", "3", "5", "7", "8"],
      fam,
    );
    for (const by of ["debt", "rate", "recent"]) both(apply, TROVES, by, DOWN, UP, fam);
    assert.deepEqual(m[`${fam}_SORT_OPTIONS`].map((o) => o.value).sort(), Object.keys(apply.sort).sort());
  });
}

test("Basedollar's sorts keep their order", () => {
  for (const by of ["debt", "rate", "recent"]) both(m.BASEDOLLAR_APPLY, TROVES, by, DOWN, UP, "Basedollar");
  const three = TROVES.slice(0, 3);
  both(m.BASEDOLLAR_APPLY, three, "collateral", ["1", "3", "2"], ["2", "3", "1"], "Basedollar");
});

test("PWN's sorts keep their order", () => {
  const loan = (id, createdAt, closedAt) => ({ id, createdAt, closedAt, eventCount: Number(id), expirationAt: null });
  const loans = [loan("1", 10, null), loan("2", 20, 90), loan("3", 30, 80)];
  both(m.PWN_APPLY, loans, "created", ["3", "2", "1"], ["1", "2", "3"], "PWN");
  both(m.PWN_APPLY, loans, "events", ["3", "2", "1"], ["1", "2", "3"], "PWN");
  both(m.PWN_APPLY, loans, "settled", ["2", "3", "1"], ["1", "3", "2"], "PWN");
  assert.deepEqual(
    m.PWN_SORT_OPTIONS.map((o) => o.value).filter((v) => !(v in m.PWN_APPLY.sort)),
    [],
  );
});

test("the Arbitrum positions' sorts keep their order", () => {
  const card = (id, row) => ({ id, row });
  const cards = [
    card("1", { lastActivityBlock: 5, lastVisitedAt: "2026-12-01", totalCollateralUsd: 10, totalDebtUsd: 4 }),
    card("2", { lastActivityBlock: 9, lastVisitedAt: "2026-12-03", totalCollateralUsd: 30, totalDebtUsd: 2 }),
    card("3", { lastActivityBlock: 7, lastVisitedAt: "2026-12-02", totalCollateralUsd: 20, totalDebtUsd: 6 }),
  ];
  both(m.ARBITRUM_POSITIONS_APPLY, cards, "activity", ["2", "3", "1"], ["1", "3", "2"], "Arbitrum");
  both(m.ARBITRUM_POSITIONS_APPLY, cards, "visited", ["2", "3", "1"], ["1", "3", "2"], "Arbitrum");
  both(m.ARBITRUM_POSITIONS_APPLY, cards, "collateral", ["2", "3", "1"], ["1", "3", "2"], "Arbitrum");
  both(m.ARBITRUM_POSITIONS_APPLY, cards, "debt", ["3", "1", "2"], ["2", "1", "3"], "Arbitrum");
});
