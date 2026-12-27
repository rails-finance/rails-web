// Crawlers: open protocols, close wallets (rails-ops ui-jobs 970). Every page under app/
// is opened with sample values, and the robots list (lib/shared/crawl-rules.ts) must
// close each page keyed by a wallet, a holder or a position and leave every other page
// open. A new route with a wallet segment fails here until the list covers it.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import {
  CLOSED_PATHS,
  OPEN_PAGE_SOURCES,
  PREVIEW_AGENTS,
  PREVIEW_CLOSED_PATHS,
  USER_FETCH_AGENTS,
  USER_FETCH_CLOSED_PATHS,
} from "../../lib/shared/crawl-rules.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** RFC 9309 matching for a Disallow-only list: `*` is any run of characters, a trailing
 *  `$` anchors the end, and a pattern matches from the start of path plus query. */
const compile = (paths) =>
  paths.map((p) => {
    const anchored = p.endsWith("$");
    const body = (anchored ? p.slice(0, -1) : p)
      .split("*")
      .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    return { pattern: p, re: new RegExp(`^${body}${anchored ? "$" : ""}`) };
  });
const RULES = compile(CLOSED_PATHS);
const PREVIEW_RULES = compile(PREVIEW_CLOSED_PATHS);
const USER_FETCH_RULES = compile(USER_FETCH_CLOSED_PATHS);
const closedBy = (url, rules = RULES) => rules.filter((r) => r.re.test(url)).map((r) => r.pattern);

/** Every page route under app/, route groups removed. */
function pageRoutes(dir = path.join(REPO, "app"), segs = []) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) {
      if (e.name === "page.tsx") out.push(segs);
      continue;
    }
    if (e.name === "api" && segs.length === 0) continue;
    const group = /^\(.*\)$/.test(e.name);
    out.push(...pageRoutes(path.join(dir, e.name), group ? segs : [...segs, e.name]));
  }
  return out;
}

const ADDR = "0x" + "ab".repeat(20);
const HASH = "0x" + "cd".repeat(32);

/** Compound V3's market keys, read from each catalog. */
const CATALOGS = {
  ethereum: "lib/compound/asset-catalog.ts",
  base: "lib/compound-base/asset-catalog.ts",
  arbitrum: "lib/compound-arbitrum/asset-catalog.ts",
};
const compoundKeys = (chain) =>
  [...fs.readFileSync(path.join(REPO, CATALOGS[chain]), "utf8").matchAll(/^ {4}key: "([a-z0-9]+)"/gm)].map((m) => m[1]);

/** Whether a page is keyed by one reader is read from its sample values' shapes, not
 *  from segment names. An address or a numeric id (a trove, CDP, NFT, event or `<pool>-<n>`
 *  slug) is a reader's key unless it is the first dynamic value under an entity section
 *  (`markets`, `assets`, `vaults`, `pools`, `ilks`), where it names a market, token, vault
 *  or pool. A 32-byte market id is never a reader's key. So `vaults/<vault>/<holder>`,
 *  `pools/<pool>/<wallet>` and a Compound `<wallet>` standing in a `[market]` segment all
 *  count as closed. */
const ENTITY_SECTIONS = new Set(["markets", "assets", "vaults", "pools", "ilks"]);
const ADDRESS_SHAPE = /(^|[^0-9a-f])0x[0-9a-f]{40}($|[^0-9a-f])/i;
const NUMERIC_SHAPE = /(^|-)\d+$/;

function isClosed(segs, values) {
  let entitySlot = false;
  for (let i = 0; i < segs.length; i++) {
    const dynamic = segs[i].startsWith("[");
    if (!dynamic) {
      entitySlot = ENTITY_SECTIONS.has(segs[i]);
      continue;
    }
    const v = values[i];
    const keyShaped = ADDRESS_SHAPE.test(v) || NUMERIC_SHAPE.test(v);
    if (keyShaped && !entitySlot) return true;
    if (keyShaped) entitySlot = false;
  }
  return false;
}

/** The sample values a segment takes in a route; several where its forms differ. */
function samples(segs, i) {
  const name = segs[i].replace(/^\[+\.*|\]+$/g, "");
  const root = `/${segs[0]}/${segs[1]}`;
  if (!segs[i].startsWith("[")) return [segs[i]];
  switch (name) {
    case "wallet":
    case "holder":
    case "address":
    case "owner":
    case "user":
    case "account":
    case "pool":
    case "asset":
    case "token":
    case "comet":
    case "controller":
    case "loanToken":
      return [ADDR];
    case "marketId":
      return [HASH];
    case "troveId":
      return ["7239472384723984723", "98234"];
    case "nft":
    case "nftId":
    case "tokenId":
    case "id":
      return ["0", "4521"];
    case "eventId":
      return [`${HASH}-12`];
    case "positionId":
      return root === "/ethereum/morpho" ? [`${HASH}-${ADDR}`, `${"cd".repeat(32)}-${ADDR}`] : [`${HASH}-${ADDR}`];
    case "position":
      return root === "/ethereum/fx" ? ["wsteth-12", "wbtc-3"] : [ADDR];
    case "vault":
      return root === "/ethereum/makerdao" ? ["31337", ADDR] : [ADDR];
    case "market":
      if (segs[1] === "compound-v3") return i === segs.length - 1 ? [ADDR] : compoundKeys(segs[0]);
      return root.startsWith("/sepolia/polaris") ? ["usdp", "peth"] : [HASH];
    case "collateralType":
      return ["wsteth"];
    case "lineKey":
      return ["alusd"];
    case "accountNumber":
      return ["0", "17"];
    case "deployment":
      return ["slipstream"];
    case "spoke":
      return ["main"];
    case "pair":
      return ["weth-usdc"];
    case "ilk":
      return ["ETH-A"];
    case "slug":
      return ["a-post"];
    case "view":
      return ["ethereum"];
    case "chain":
      return ["base"];
    case "path":
      return ["", "results"];
    default:
      throw new Error(`No sample for [${name}] in /${segs.join("/")}: add one`);
  }
}

/** Each sample of a route: its URL and the value each segment took. */
function urls(segs) {
  let acc = [[]];
  segs.forEach((_, i) => {
    acc = acc.flatMap((vals) => samples(segs, i).map((v) => [...vals, v]));
  });
  return acc.map((values) => ({ url: "/" + values.filter((v) => v !== "").join("/"), values }));
}

/** The new Polaris testnet's folder answers 404 while its record is null, and the
 *  robots list does not name an address that is not open. */
const UNOPENED = /POLARIS_TESTNET: PolarisDeployment \| null = null;/.test(
  fs.readFileSync(path.join(REPO, "lib/polaris/deployments.ts"), "utf8"),
)
  ? ["polaris-testnet"]
  : [];

const ROUTES = pageRoutes().filter((segs) => !UNOPENED.includes(segs[1]));

test("the route tree is read", () => {
  assert.ok(ROUTES.length > 400, `only ${ROUTES.length} page routes found`);
});

const SAMPLES = ROUTES.flatMap((segs) => urls(segs).map((u) => ({ ...u, segs, closed: isClosed(segs, u.values) })));

test("every page keyed by a wallet, holder or position is closed", () => {
  const open = SAMPLES.filter((s) => s.closed && closedBy(s.url).length === 0).map(
    (s) => `${s.url}  (/${s.segs.join("/")})`,
  );
  assert.deepEqual(open, [], "left open to crawlers");
});

test("every protocol, market, vault and explainer page stays open", () => {
  const closed = SAMPLES.filter((s) => !s.closed && closedBy(s.url).length > 0).map(
    (s) => `${s.url}  (/${s.segs.join("/")}) by ${closedBy(s.url).join(", ")}`,
  );
  assert.deepEqual(closed, [], "closed to crawlers");
});

test("the classifier closes a wallet under an entity segment", () => {
  assert.ok(isClosed(["base", "x", "pools", "[pool]", "[wallet]"], ["base", "x", "pools", ADDR, ADDR]));
  assert.ok(isClosed(["base", "x", "[market]"], ["base", "x", ADDR]));
  assert.ok(!isClosed(["base", "x", "pools", "[pool]"], ["base", "x", "pools", ADDR]));
});

/** Next's route matching for a `headers()` source. */
const { pathToRegexp } = createRequire(path.join(REPO, "package.json"))("next/dist/compiled/path-to-regexp");
const CACHE_SOURCES = OPEN_PAGE_SOURCES.map((source) => ({
  source,
  re: pathToRegexp(source, [], { strict: true, sensitive: false, delimiter: "/" }),
}));

test("no page keyed by a wallet or a position takes the CDN cache header", () => {
  const cached = SAMPLES.filter((s) => s.closed)
    .map((s) => ({ s, by: CACHE_SOURCES.filter((c) => c.re.test(s.url)).map((c) => c.source) }))
    .filter(({ by }) => by.length)
    .map(({ s, by }) => `${s.url}  (/${s.segs.join("/")}) by ${by.join(", ")}`);
  assert.deepEqual(cached, [], "cached for every reader");
  for (const u of ["/ethereum/spark", "/protocols", `/ethereum/morpho/vaults/${ADDR}`])
    assert.ok(
      CACHE_SOURCES.some((c) => c.re.test(u)),
      u,
    );
});

test("router payloads and the api are closed; a listing's query is not", () => {
  for (const u of ["/ethereum/spark?_rsc=1x2y3", "/protocols.rsc", "/api/vaults/positions?chainId=1"])
    assert.ok(closedBy(u).length > 0, u);
  for (const u of [
    "/ethereum/spark?sort=debt",
    "/ethereum/liquity-v2/stability-pool",
    "/sepolia/polaris/reserve-loans",
  ])
    assert.deepEqual(closedBy(u), [], u);
});

test("link-preview fetchers read shared position, map and event links, never the wallet page", () => {
  const W = "0x" + "ab".repeat(20);
  const shared = [
    `/ethereum/liquity-v2/trove/wsteth/98234`,
    `/ethereum/aave-v3/${W}`,
    `/ethereum/aave-v3/map/${W}`,
    `/ethereum/aave-v3/${W}/event/${HASH}-12`,
    `/ethereum/morpho/vaults/${ADDR}/${W}`,
  ];
  assert.equal(PREVIEW_AGENTS.length, 6);
  for (const agent of PREVIEW_AGENTS) {
    for (const u of shared) assert.deepEqual(closedBy(u, PREVIEW_RULES), [], `${agent} ${u}`);
    for (const u of [`/wallet/${W}`, "/api/vaults/positions", "/ethereum/spark?_rsc=1x"])
      assert.ok(closedBy(u, PREVIEW_RULES).length > 0, `${agent} ${u}`);
  }
  // The `*` group keeps them all closed.
  for (const u of [...shared, `/wallet/${W}`]) assert.ok(closedBy(u).length > 0, `* ${u}`);
});

test("user-triggered fetchers read wallet and position pages, never the api, exports or router payloads", () => {
  const W = "0x" + "ab".repeat(20);
  const open = [
    `/wallet/${W}`,
    `/wallet/example.eth`,
    `/ethereum/liquity-v2/trove/WETH/98234`,
    `/ethereum/aave-v3/${W}`,
    `/ethereum/makerdao/31000`,
    `/ethereum/uniswap-v3/position/12345`,
    `/ethereum/aave-v3/${W}/event/${HASH}-12`,
  ];
  assert.deepEqual(USER_FETCH_AGENTS, ["Claude-User", "ChatGPT-User", "Perplexity-User"]);
  for (const u of open) assert.deepEqual(closedBy(u, USER_FETCH_RULES), [], u);
  for (const u of ["/api/vaults/positions", "/export/abc", "/ethereum/spark?_rsc=1x", "/ethereum/spark.rsc"])
    assert.ok(closedBy(u, USER_FETCH_RULES).length > 0, u);
});
