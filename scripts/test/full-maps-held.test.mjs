// The full-screen maps are held by one switch (FULL_MAPS_ON,
// lib/shared/position-maps.ts): every map page redirects (proxy.ts,
// fullMapExit), and no page draws a link to one. Polaris,
// frozen (decision 0074), keeps its map. The event maps are held by
// EVENT_MAPS_ON.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  EVENT_MAPS_ON,
  FULL_MAP_EXITS,
  FULL_MAPS_ON,
  fullMapExit,
  fullMapShown,
} from "../../lib/shared/position-maps.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const A = "0xabcdef0000000000000000000000000000000001";

function walk(dir, out = []) {
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (name === "node_modules" || name.startsWith(".")) continue;
    if (statSync(path.join(ROOT, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/** Each full-screen map's base path, from the app's `map` directories: route groups dropped. */
const mapBases = () =>
  [
    ...new Set(
      walk("app")
        .filter((f) => /\/map\/(page\.tsx|\[address\]\/page\.tsx)$/.test(f))
        .map((f) =>
          f
            .replace(/\/(page\.tsx|\[address\]\/page\.tsx)$/, "")
            .replace(/\/\([^)]+\)/g, "")
            .replace(/^app/, ""),
        ),
    ),
  ].sort();

test("the switches are off for this push", () => {
  assert.equal(FULL_MAPS_ON, false);
  assert.equal(EVENT_MAPS_ON, false);
});

test("every full-screen map page but Polaris's redirects while its switch is off", () => {
  const bases = mapBases();
  assert.ok(bases.length >= 10, `found the map pages: ${bases.join(", ")}`);
  for (const base of bases) {
    if (base.startsWith("/sepolia/polaris")) {
      assert.equal(fullMapShown("polaris"), true, "Polaris keeps its map");
      assert.equal(fullMapExit(`${base}/${A}`), null, "Polaris's map is not redirected");
      continue;
    }
    assert.ok(FULL_MAP_EXITS[base], `${base} has an exit`);
    assert.equal(fullMapShown(FULL_MAP_EXITS[base].family), FULL_MAPS_ON, `${base} follows the switch`);
    assert.notEqual(fullMapExit(`${base}/${A}`), null, `${base}/<address> redirects`);
    assert.notEqual(fullMapExit(base), null, `${base} redirects`);
  }
});

test("an address lands on its wallet's page, anything else on the listing", () => {
  assert.equal(fullMapExit(`/ethereum/aave-v3/map/${A}`), `/wallet/${A}?protocol=aave-v3`);
  assert.equal(
    fullMapExit(`/ethereum/liquity-v2/map/${A.toUpperCase().replace("0X", "0x")}`),
    `/wallet/${A}?protocol=liquity-v2`,
  );
  assert.equal(fullMapExit("/ethereum/spark/map/vitalik.eth"), "/wallet/vitalik.eth?protocol=spark");
  assert.equal(fullMapExit(`/ethereum/cow/map/${A}`), `/ethereum/cow/${A}`);
  assert.equal(fullMapExit("/ethereum/cow/map/a%3Fb%2Fc%23d.eth"), "/ethereum/cow/a%3Fb%2Fc%23d.eth");
  assert.equal(fullMapExit("/ethereum/liquity-v2/map"), "/ethereum/liquity-v2");
  assert.equal(fullMapExit("/ethereum/morpho/map/not-an-address"), "/ethereum/morpho");
  assert.equal(fullMapExit("/ethereum/morpho/map/%E0%A4%A"), "/ethereum/morpho");
  assert.equal(fullMapExit("/ethereum/aave-v3/markets"), null);
  assert.equal(fullMapExit(`/ethereum/aave-v3/${A}`), null);
});

test("proxy.ts asks for every Ethereum map path, and redirects temporarily", () => {
  const proxy = read("proxy.ts");
  assert.match(proxy, /"\/ethereum\/:protocol\/map"/);
  assert.match(proxy, /"\/ethereum\/:protocol\/map\/:address"/);
  assert.match(proxy, /"\/base\/:path\*"/);
  assert.match(proxy, /"\/arbitrum\/:path\*"/);
  assert.match(proxy, /NextResponse\.redirect\(new URL\(exit, request\.url\), 307\)/);
});

// Every file that builds a full-screen map's href, and the gate that keeps
// the link off the page while the switch is off. A new caller fails here
// until it is gated and listed.
// BUILDER names the href helpers, every `*_MAP_PATH` constant, and a
// template literal that writes `/map` or `/map/${…}` into a path.
const BUILDER =
  /\b(aaveV3MapHref|aaveV4MapHref|compoundV3MapHref|cowMapHref|liquityV2MapHref|morphoMapHref|sparkMapHref|lidoLendMapHref|liquityTroveMapHref|[A-Z0-9_]+_MAP_PATH)\b|`[^`\n]*\/map(\/\$\{|`)/;
const MENU = ["components/shared/wallet-positions-menu.tsx", "fullMapShown(trail.map.family)"];
const GATES = {
  // The heading trails: the menu draws their map row only where it shows.
  "components/protocol/aave-v3/aave-v3-trail.tsx": MENU,
  "components/protocol/aave-v4/aave-v4-trail.tsx": MENU,
  "components/protocol/compound/compound-v3-trail.tsx": MENU,
  "components/protocol/liquity/liquity-v2-trail.tsx": MENU,
  "components/protocol/lido-lend/lido-lend-trail.tsx": MENU,
  "components/protocol/morpho/morpho-trail.tsx": MENU,
  "components/protocol/spark/spark-trail.tsx": MENU,
  "components/protocol/cow/cow-map-menu-item.tsx": [
    "components/protocol/cow/cow-map-menu-item.tsx",
    'fullMapShown("cow")',
  ],
  "app/(app)/ethereum/liquity-v2/info/page.tsx": [
    "app/(app)/ethereum/liquity-v2/info/page.tsx",
    'fullMapShown("liquity-v2")',
  ],
  "components/protocol/aave-v3/aave-v3-info.tsx": [
    "components/protocol/aave-v3/aave-v3-info.tsx",
    'fullMapShown("aave-v3")',
  ],
  "app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx": [
    "app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx",
    'holder && fullMapShown("liquity-v2")',
  ],
  // The Trove's first view: its button draws `one.href` only where the map shows.
  "lib/liquity-v2/trove-map-strip.ts": [
    "components/protocol/liquity/liquity-trove-one-map.tsx",
    'mapHref={fullMapShown("liquity-v2") ? one.href : null}',
  ],
  "lib/liquity-v2/trove-map-strip-load.ts": [
    "components/protocol/liquity/liquity-trove-one-map.tsx",
    'mapHref={fullMapShown("liquity-v2") ? one.href : null}',
  ],
  // The event maps: neither page draws one while EVENT_MAPS_ON is off.
  "components/protocol/liquity/liquity-event-map.tsx": [
    "app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/event/[eventId]/page.tsx",
    "EVENT_MAPS_ON && event && holder",
  ],
  // Aave V3's position maps are off on every host (POSITION_MAP_FAMILIES).
  "components/protocol/aave-v3/aave-account-map-strip.tsx": [
    "app/(app)/ethereum/aave-v3/[wallet]/page.tsx",
    'positionMapsShown("aave-v3")',
  ],
  "components/protocol/aave-v3/aave-v3-first-view-map.tsx": [
    "app/(app)/ethereum/aave-v3/[wallet]/page.tsx",
    'positionMapsShown("aave-v3")',
  ],
};

test("no page draws a link to a full-screen map while its switch is off", () => {
  const callers = [...walk("app"), ...walk("components"), ...walk("lib")]
    .filter((f) => /\.(ts|tsx)$/.test(f))
    // The map pages themselves, which proxy.ts never lets run, and where the hrefs are made.
    .filter(
      (f) =>
        !/\/map\//.test(f) &&
        !/\/map-routes\.ts$/.test(f) &&
        !/map-page-params\.ts$/.test(f) &&
        !/compound-one-map-page\.tsx$/.test(f),
    )
    // Where Lido Lend's href is made, Polaris (frozen, keeps its map), and the switch's exit table.
    .filter((f) => f !== "lib/lido-lend/deployment.ts" && f !== "lib/shared/position-maps.ts" && !/polaris/.test(f))
    .filter((f) => BUILDER.test(read(f)));
  const ungated = callers.filter((f) => !GATES[f]);
  assert.deepEqual(ungated, [], `these files build a full-screen map link with no gate listed: ${ungated.join(", ")}`);
  for (const f of callers) {
    const [gate, token] = GATES[f];
    assert.ok(read(gate).includes(token), `${f}: ${gate} keeps its gate (${token})`);
  }
  assert.equal(fullMapShown("liquity-v2"), false, "the gates are closed while FULL_MAPS_ON is false");
  assert.ok(
    read("app/(app)/ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]/page.tsx").includes(
      "if (!EVENT_MAPS_ON || !rawEventId) return null;",
    ),
  );
});

test("CoW's exit encodes the name it writes into the path", () => {
  const cow = FULL_MAP_EXITS["/ethereum/cow/map"];
  const exit = cow.wallet("We?ird/Na#me.eth");
  assert.equal(exit, "/ethereum/cow/we%3Fird%2Fna%23me.eth");
  const url = new URL(exit, "https://rails.test");
  assert.equal(url.pathname, exit, "the name stays in the path");
  assert.equal(url.search, "", "the name adds no query");
  assert.equal(url.hash, "", "the name adds no fragment");
});

// A map line's filter (`?box=…&by=…`) reads the map that drew the line.
// While that map is held, each page's box check answers no before any
// loader runs, so the page opens whole. Each entry is a file and the gate
// it must keep; the pages that read a box go through one of these.
const BOX_GATES = [
  ["app/(app)/ethereum/aave-v3/[wallet]/page.tsx", 'return fullMapShown("aave-v3") && !!one(sp.box)'],
  ["app/(app)/ethereum/aave-v3/[wallet]/page.tsx", "if (!boxAsked(sp)) return null;"],
  ["app/(app)/ethereum/spark/[wallet]/page.tsx", 'return fullMapShown("spark") && !!one(sp.box)'],
  ["app/(app)/ethereum/spark/[wallet]/page.tsx", "if (!boxAsked(sp)) return null;"],
  ["lib/compound-v3/box-filter.ts", 'return fullMapShown("compound-v3") && !!one(sp.box)'],
  ["lib/compound-v3/box-filter.ts", "if (!compoundBoxAsked(sp)) return null;"],
  ["lib/liquity-v2/rail-map-load.ts", 'if (!fullMapShown("liquity-v2")) return null;'],
  ["app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx", 'const box = fullMapShown("liquity-v2")'],
  [
    "app/(app)/ethereum/liquity-v2/stability-pool/[collateralType]/[wallet]/page.tsx",
    'fullMapShown("liquity-v2") ? liquityRouteName(',
  ],
];

test("a ?box= link reads no map while its map is held", () => {
  for (const [f, gate] of BOX_GATES) assert.ok(read(f).includes(gate), `${f} keeps its box gate (${gate})`);
  for (const family of ["aave-v3", "spark", "compound-v3", "liquity-v2"])
    assert.equal(fullMapShown(family), false, `${family}'s box gate is closed`);
  // Every page that reads `sp.box` or `query.box`, or hands its query to
  // Compound's filter, reaches a loader only through a gate above.
  const LOADERS = /\b(aaveBoxFilter|sparkBoxFilter|compoundBoxFilter|liquityRouteTxs|loadLiquityRail)\(/;
  const readers = walk("app")
    .filter((f) => /page\.tsx$/.test(f) && !/\/map\//.test(f) && !/polaris/.test(f))
    .filter((f) => /\b(sp|query\??)\.box\b|compoundBoxFilterOf\(/.test(read(f)));
  assert.ok(readers.length >= 7, `found the box pages: ${readers.join(", ")}`);
  for (const f of readers) {
    const src = read(f);
    const gated =
      /function boxAsked[\s\S]*?fullMapShown\(/.test(src) ||
      src.includes("compoundBoxFilterOf(") ||
      src.includes("loadLiquityRouteTxs(");
    assert.ok(gated, `${f} reads ?box= through a held gate`);
    if (LOADERS.test(src))
      assert.match(src, /if \(!boxAsked\(sp\)\) return null;/, `${f} calls its loader after the gate`);
  }
});
