// The value held in open positions: an explorer adds only when its row is
// counted with a finite figure, every launched explorer must answer, and the
// total is recomputed.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import {
  exemptionOf,
  figuresExplorerHook,
  formatValueHeld,
  groupLeftOut,
  settleValueHeld,
  spokenValueHeld,
} from "../../lib/home/value-held.ts";

const roster = [
  { id: "aave-v3", slug: "aave-v3", chainId: 1, label: "Aave V3", chainName: "Ethereum" },
  { id: "maple", slug: "maple", chainId: 1, label: "Maple", chainName: "Ethereum" },
  { id: "fluid", slug: "fluid", chainId: 1, label: "Fluid", chainName: "Ethereum" },
];
const row = (protocol, o = {}) => ({
  protocol,
  chainId: 1,
  counted: true,
  usd: 100,
  block: { from: 5, to: 5 },
  blockTime: null,
  priceSource: "on-chain_oracle",
  priceOracleOwner: "own",
  leftOut: [],
  ...o,
});
const data = (explorers, totalUsd) => ({ computedAt: "2026-11-02T00:00:00Z", totalUsd, explorers, overlaps: [] });
const quiet = () => {
  const orig = console.error;
  console.error = () => {};
  return () => (console.error = orig);
};

test("counted rows add; an uncounted row is named, not added", () => {
  const v = settleValueHeld(
    data(
      [
        row("aave-v3", { usd: 300 }),
        row("maple", { usd: 100, priceOracleOwner: "aave-v3" }),
        row("fluid", { counted: false, usd: null, reason: "no USD price" }),
      ],
      400,
    ),
    roster,
  );
  assert.equal(v.totalUsd, 400);
  assert.deepEqual(
    v.rows.map((r) => [r.label, r.share]),
    [
      ["Aave V3", 0.75],
      ["Maple", 0.25],
    ],
  );
  assert.equal(v.rows[1].oracleOf, "Aave V3's oracle");
  assert.equal(v.rows[1].prices, "on-chain oracle");
  assert.equal(v.rows[1].exemption, null);
  assert.deepEqual(v.notCounted, [
    {
      protocol: "fluid",
      chainId: 1,
      surface: null,
      href: null,
      label: "Fluid",
      chainName: "Ethereum",
      reason: "no USD price",
    },
  ]);
});

test("a launched explorer with no row omits the value", () => {
  const restore = quiet();
  const v = settleValueHeld(data([row("aave-v3"), row("maple")], 200), roster);
  restore();
  assert.equal(v, null);
});

test("a total that disagrees by more than a dollar omits the value", () => {
  const restore = quiet();
  const rows = [row("aave-v3"), row("maple"), row("fluid", { counted: false, usd: null })];
  assert.equal(settleValueHeld(data(rows, 205), roster), null);
  restore();
  assert.notEqual(settleValueHeld(data(rows, 200.5), roster), null);
});

test("a counted row outside the roster is checked against the total, not stated", () => {
  const restore = quiet();
  const rows = [
    row("aave-v3"),
    row("maple"),
    row("fluid", { counted: false, usd: null }),
    row("sky-savings", { usd: 50 }),
  ];
  const v = settleValueHeld(data(rows, 250), roster);
  // The server's total leaves the row out: the response disagrees with itself.
  const short = settleValueHeld(data(rows, 200), roster);
  restore();
  assert.equal(v.totalUsd, 200);
  assert.deepEqual(
    v.rows.map((r) => r.label),
    ["Aave V3", "Maple"],
  );
  assert.equal(v.rows[0].share, 0.5);
  assert.equal(short, null);
});

test("a counted row without a finite figure is not counted", () => {
  const restore = quiet();
  const v = settleValueHeld(
    data([row("aave-v3"), row("maple", { usd: null }), row("fluid", { counted: false, usd: null })], 100),
    roster,
  );
  restore();
  assert.equal(v.rows.length, 1);
  assert.equal(v.notCounted[0].label, "Maple");
});

test("rows match on slug and chain; the vaults surface reads after the chain", () => {
  const r = [{ id: "morpho-base", slug: "morpho", chainId: 8453, label: "Morpho Blue", chainName: "Base" }];
  const v = settleValueHeld(
    {
      computedAt: "2026-11-02T00:00:00Z",
      totalUsd: 50,
      overlaps: [],
      explorers: [
        { ...row("morpho", { chainId: 8453, counted: false, usd: null, reason: "no price" }) },
        { ...row("morpho", { chainId: 8453, surface: "vaults", usd: 50 }) },
      ],
    },
    r,
  );
  assert.equal(v.rows[0].chainName, "Base vaults");
  assert.deepEqual(v.notCounted, [
    {
      protocol: "morpho-base",
      chainId: 8453,
      surface: null,
      href: null,
      label: "Morpho Blue",
      chainName: "Base",
      reason: "no price",
    },
  ]);
  assert.equal(v.rows[0].surface, "vaults");
});

// Aave's vaults are Aave V3 Ethereum's Vaults section (ui-jobs 789): the server
// sends aave-v3@1 twice, the markets row and the vaults row (ui-jobs 905). The
// roster entry is built from the real roster as lib/home/value-held-data.ts maps
// it, so a renamed vaults sub-page fails here. protocols.ts imports through `@/`,
// so this resolves `@/` and extensionless paths as chain-launch.test.mjs does.
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { LAUNCHED_PROTOCOLS } = await import("../../lib/shared/protocols.ts");
const { CHAINS } = await import("../../lib/shared/chains.ts");

const aaveV3 = LAUNCHED_PROTOCOLS.find((p) => p.id === "aave-v3" && p.chainId === 1);
const aaveRoster = [
  {
    id: aaveV3.id,
    slug: aaveV3.slug,
    protocolKey: aaveV3.protocolKey,
    chainId: aaveV3.chainId,
    label: aaveV3.label,
    chainName: CHAINS[aaveV3.chainId].name,
    href: aaveV3.listingHref,
    vaultsHref: aaveV3.subPages.find((s) => s.segment === "vaults")?.href,
  },
];

/** Runs fn with console.error captured, restoring it whatever fn does. */
const withErrors = (fn) => {
  const orig = console.error;
  const said = [];
  console.error = (...a) => said.push(a.join(" "));
  try {
    return { result: fn(), said };
  } finally {
    console.error = orig;
  }
};

test("Aave V3 Ethereum's markets and vaults rows are both stated and both add", () => {
  const { result: v, said } = withErrors(() =>
    settleValueHeld(
      data([row("aave-v3", { usd: 300 }), row("aave-v3", { surface: "vaults", usd: 100 })], 400),
      aaveRoster,
    ),
  );
  assert.ok(aaveRoster[0].vaultsHref, "Aave V3 Ethereum has a vaults sub-page");
  assert.deepEqual(
    v.rows.map((r) => [r.key, r.chainName, r.surface, r.href]),
    [
      ["aave-v3:", "Ethereum", null, aaveV3.listingHref],
      ["aave-v3:vaults", "Ethereum vaults", "vaults", `${aaveV3.href}/vaults`],
    ],
  );
  assert.equal(v.totalUsd, 400);
  assert.equal(
    said.some((s) => s.includes("outside the roster")),
    false,
  );
  // The /about/figures links carry distinct hooks.
  assert.deepEqual(
    v.rows.map((r) => figuresExplorerHook(r, r.label)),
    ["1:Aave V3", "1:Aave V3:vaults"],
  );
});

test('a counted row under the retired protocol "aave" is logged and left out of the headline', () => {
  const { result: v, said } = withErrors(() =>
    settleValueHeld(data([row("aave-v3", { usd: 300 }), row("aave", { usd: 100 })], 400), aaveRoster),
  );
  assert.deepEqual(
    v.rows.map((r) => r.key),
    ["aave-v3:"],
  );
  assert.equal(v.totalUsd, 300);
  assert.ok(said.includes("value-held: counted rows outside the roster, not stated: aave@1"));
});

test("stale assets read as one line per explorer", () => {
  const lines = groupLeftOut("Spark", "Ethereum", [
    { what: "LBTC", reason: "its price is 4.0 days older than the positions' block (the limit is 24 hours)", usd: 98 },
    { what: "sDAI", reason: "its price is 4.3 days older than the positions' block (the limit is 24 hours)", usd: 2 },
    { what: "SEAM", reason: "a constant", usd: null },
  ]);
  assert.deepEqual(lines, [
    {
      label: "Spark",
      chainName: "Ethereum",
      what: "2 assets",
      usd: 100,
      reason: "a stored price more than 24 hours older than the positions",
    },
    { label: "Spark", chainName: "Ethereum", what: "SEAM", usd: null, reason: "a constant" },
  ]);
});

test("the headline total reads in whole dollars, spoken rounded", () => {
  assert.equal(formatValueHeld(38_410_261_859.4), "$38,410,261,859");
  assert.equal(spokenValueHeld(38_410_261_859), "about 38.4 billion dollars");
  assert.equal(spokenValueHeld(18_400_000), "about 18.4 million dollars");
});

test("the exemption clause is read from the end of the price source", () => {
  assert.equal(
    exemptionOf(
      "Market AMM price_oracle times the borrowed token at the Aave V3 oracle (getAssetPrice); crvUSD's Aave price is exempt from the 24-hour limit",
    ),
    "crvUSD's Aave price is exempt from the 24-hour limit",
  );
  assert.equal(exemptionOf("Aave V3 oracle (getAssetPrice)"), null);
  assert.equal(exemptionOf(null), null);
});
