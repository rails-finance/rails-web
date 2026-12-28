// A family's events and its groups agree on the asset menu (`ASSET_MENU`): both
// name their assets, or neither does. The events are the saved ones under
// scripts/, read with the kinds each family's type lists. Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { register } from "node:module";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const root = new URL("../../", import.meta.url);
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root.href)};
export async function resolve(specifier, context, next) {
  const at = specifier.startsWith("@/") ? root + specifier.slice(2) : specifier.startsWith(".") && context.parentURL?.startsWith("file:") ? new URL(specifier, context.parentURL).href : null;
  if (at) {
    for (const ext of [".ts", ".tsx"]) {
      const url = at + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { ASSET_MENU, getEventAssetKeys } = await import("../../lib/shared/event-filter-helpers.ts");
const { makerServedFolder, mapleServedFolder, morphoServedFolder } = await import(
  "../../lib/sources/api/lender-folder-wire.ts"
);
const { compoundV2ServedFolder } = await import("../../lib/sources/api/compound-folder-wire.ts");
const { ebisuServedFolder } = await import("../../lib/sources/api/ebisu-folder.ts");
const { asymmetryServedFolder } = await import("../../lib/sources/api/asymmetry-folder.ts");
const { basedollarServedFolder } = await import("../../lib/sources/api/basedollar-folder.ts");
const { folderAggregates } = await import("../../lib/shared/timeline-folder.ts");
const { buildMapleTimeline } = await import("../../lib/sources/api/maple-timeline.ts");

const event = (protocol, eventType, data = {}) => ({
  actionType: eventType,
  flows: [],
  context: { protocol, data: { eventType, ...data } },
});

/** Every saved event, by family. */
const saved = {};
const keep = (e) => (saved[e.context.protocol] ??= []).push(e);
const walk = (o) => {
  if (!o || typeof o !== "object") return;
  if (o.actionType && o.context?.protocol && o.context.data) keep(o);
  for (const v of Object.values(o)) walk(v);
};
for (const name of readdirSync(new URL("scripts/", root), { recursive: true })) {
  if (!name.endsWith(".json")) continue;
  const text = readFileSync(new URL(`scripts/${name}`, root), "utf8");
  if (!text.includes('"actionType"') && !/maple/.test(name)) continue;
  const json = JSON.parse(text);
  walk(json);
  // Maple's are saved as the index's rows.
  for (const f of json.fixtures ?? [json])
    if (/maple/.test(name) && f?.rows && f.wallet) buildMapleTimeline(f.rows, f.wallet).events.forEach(keep);
}

/** A family's kinds, from its type. */
const shape = readFileSync(new URL("lib/shared/types/event-shape.ts", root), "utf8");
const TYPE = {
  "aave-v3": "AaveV3",
  "aave-v4": "AaveV4",
  spark: "Spark",
  compound: "Compound",
  "compound-v2": "CompoundV2",
  dolomite: "Dolomite",
  maple: "Maple",
  moonwell: "Moonwell",
  pwn: "Pwn",
};
const kindsOf = (family) => {
  const union = shape.match(new RegExp(`export type ${TYPE[family]}EventType =([^;]*);`))?.[1] ?? "";
  return [...union.replace(/\/\/.*/g, "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
};
/** The kinds that move no token. */
const MOVES_NONE = { "aave-v3": ["emode"], spark: ["emode"], dolomite: ["call"] };
/** The kinds no saved event holds, with the asset field its family's type requires. */
const UNSAVED = [
  event("aave-v3", "bad_debt_written_off", { reserveSymbol: "USDC" }),
  event("spark", "transfer_in", { reserveSymbol: "USDC" }),
  event("dolomite", "vaporize", { marketSymbol: "USDC" }),
];

const families = Object.keys(ASSET_MENU);
for (const family of families.filter((f) => ASSET_MENU[f]))
  test(`${family}: every kind that moves a token names an asset`, () => {
    const kinds = kindsOf(family);
    assert.ok(kinds.length > 0, "no kinds read from the type");
    const events = [...(saved[family] ?? []), ...UNSAVED.filter((e) => e.context.protocol === family)];
    const none = MOVES_NONE[family] ?? [];
    const held = new Set(events.map((e) => e.context.data.eventType));
    assert.deepEqual(
      kinds.filter((k) => !held.has(k) && !none.includes(k)),
      [],
      "kinds with no event to test",
    );
    const bare = events.filter((e) => !none.includes(e.context.data.eventType) && getEventAssetKeys(e).length === 0);
    assert.deepEqual([...new Set(bare.map((e) => e.context.data.eventType))], []);
  });

test("a family with no asset menu names no asset on any event", () => {
  const named = families
    .filter((f) => !ASSET_MENU[f])
    .filter((f) => (saved[f] ?? []).some((e) => getEventAssetKeys(e).length > 0));
  assert.deepEqual(named, []);
  for (const f of ["makerdao", "morpho", "ebisu", "asymmetry"]) assert.ok(saved[f]?.length > 0, `${f}: no saved event`);
});

const leg = (asset, verb = "Moved") => ({
  asset,
  assetKeyKind: "poolKey",
  verb,
  amount: "5000000000000000000",
  count: 5,
  provWhat: "",
});
const folder = (...legs) => ({
  id: "f",
  kind: "k",
  count: 5,
  txCount: 5,
  ordinalFirst: 1,
  ordinalLast: 5,
  firstAt: 0,
  lastAt: 1,
  firstBlock: 0,
  lastBlock: 1,
  legs,
  counts: [],
  other: 0,
  stateBefore: null,
  stateAfter: null,
  outlier: null,
  flows: null,
  actors: null,
  byDay: [],
  cells: null,
});
const token = (symbol) => ({ symbol, decimals: 18 });
const pair = folder(leg("collateral"), leg("debt"));
const drawn = (f) => folderAggregates(f).map((a) => a.symbol);

test("a fixed pair's groups draw their tokens and file them under none", () => {
  const groups = {
    makerdao: [makerServedFolder(folder(leg("collateral"), leg("debtDai")), "ETH-A"), ["ETH", "DAI"]],
    morpho: [
      morphoServedFolder(folder(leg("collateral"), leg("loan")), { loan: token("USDC"), collateral: token("wstETH") }),
      ["wstETH", "USDC"],
    ],
    ebisu: [ebisuServedFolder(pair, "sUSDe"), null],
    asymmetry: [asymmetryServedFolder(pair, "ysyBOLD"), null],
    basedollar: [basedollarServedFolder(pair, "WETH"), null],
  };
  for (const [family, [served, tokens]] of Object.entries(groups)) {
    assert.equal(ASSET_MENU[family], false, family);
    assert.deepEqual(
      served.legs.map((l) => l.symbol),
      [null, null],
      family,
    );
    if (tokens) assert.deepEqual(drawn(served), tokens, family);
  }
});

test("a receipt token's leg is filed under the asset its events are", () => {
  const maple = mapleServedFolder(folder(leg("syrupusdc"), leg("shares:syrupusdc", "Received")));
  assert.deepEqual(
    maple.legs.map((l) => l.symbol),
    ["USDC", "USDC"],
  );
  assert.deepEqual(drawn(maple), ["USDC", "syrupUSDC"]);
  assert.equal(folderAggregates(maple)[1].iconSymbol, undefined, "the shares wear their mark");
  const v2 = compoundV2ServedFolder(folder({ ...leg("usdc", "Sent"), assetKeyKind: "marketKey" }));
  assert.equal(v2.legs[0].symbol, "USDC");
  assert.deepEqual(drawn(v2), ["cUSDC"]);
});

const [browser, js] = await Promise.all([launch(), bundle("asset-menu.dom.tsx")]);
after(() => browser?.close());
const opts = { skip: browser ? false : "Chromium did not start" };
const open = async (how, query) => {
  const { ctx, page } = await openPage(browser, {
    html: shell(""),
    js: `history.replaceState(null, "", ${JSON.stringify(query)});\nwindow.how = ${JSON.stringify(how)};\n${js}`,
    viewport: { width: 800, height: 600 },
  });
  await page.locator("#state[data-settled]").waitFor({ state: "attached" });
  const state = JSON.parse(await page.locator("#state").textContent());
  await ctx.close();
  return state;
};

test("a saved link's hidden asset hides nothing where the timeline has no asset menu", opts, async () => {
  for (const family of ["makerdao", "morpho"])
    assert.deepEqual(await open({ family }, "?hideAssets=DAI,ETH,USDC"), {
      shown: 3,
      filtered: false,
      hidden: [],
      menu: [],
      link: null,
    });
});

test("a saved link's hidden asset still hides it where the timeline has the menu", opts, async () => {
  const state = await open({ family: "spark", assets: ["DAI", "USDC", "USDC"] }, "?hideAssets=DAI");
  assert.deepEqual(state, { shown: 2, filtered: true, hidden: ["DAI"], menu: ["USDC", "DAI"], link: "DAI" });
});
