// Crawlers: open protocols, close wallets (rails-ops ui-jobs 970). Every page under app/
// is opened with sample values, and the robots list (lib/shared/crawl-rules.ts) must
// close each page keyed by a wallet, a holder or a position and leave every other page
// open. A new route with a wallet segment fails here until the list covers it.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CLOSED_PATHS, PREVIEW_AGENTS, PREVIEW_CLOSED_PATHS } from "../../lib/shared/crawl-rules.ts";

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
  optimism: "lib/compound-v3-optimism/asset-catalog.ts",
};
const compoundKeys = (chain) =>
  [...fs.readFileSync(path.join(REPO, CATALOGS[chain]), "utf8").matchAll(/^ {4}key: "([a-z0-9]+)"/gm)].map((m) => m[1]);

/** Wallet, holder and position segments. A MakerDAO `[vault]` is a CDP; a Compound V3
 *  `[market]` standing last is the holder view. */
const KEYED = new Set([
  "wallet",
  "holder",
  "address",
  "owner",
  "user",
  "account",
  "troveId",
  "positionId",
  "nft",
  "nftId",
  "tokenId",
  "position",
  "id",
  "eventId",
]);

function isClosed(segs) {
  const route = "/" + segs.join("/");
  if (route.startsWith("/wallet/") || route.startsWith("/export/")) return true;
  if (/^\/ethereum\/makerdao\/\[vault\]/.test(route)) return true;
  if (/^\/[a-z]+\/compound-v3\/\[market\]$/.test(route)) return true;
  return segs.some((s) => KEYED.has(s.replace(/^\[+\.*|\]+$/g, "")));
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
      return root === "/sepolia/polaris" ? ["usdp", "peth"] : [HASH];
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
    case "path":
      return ["", "results"];
    default:
      throw new Error(`No sample for [${name}] in /${segs.join("/")}: add one`);
  }
}

function urls(segs) {
  let acc = [""];
  segs.forEach((_, i) => {
    acc = acc.flatMap((a) => samples(segs, i).map((v) => (v === "" ? a : `${a}/${v}`)));
  });
  return acc.map((u) => u || "/");
}

const ROUTES = pageRoutes();

test("the route tree is read", () => {
  assert.ok(ROUTES.length > 400, `only ${ROUTES.length} page routes found`);
});

test("every page keyed by a wallet, holder or position is closed", () => {
  const open = [];
  for (const segs of ROUTES.filter(isClosed))
    for (const u of urls(segs)) if (closedBy(u).length === 0) open.push(`${u}  (/${segs.join("/")})`);
  assert.deepEqual(open, [], "left open to crawlers");
});

test("every protocol, market, vault and explainer page stays open", () => {
  const closed = [];
  for (const segs of ROUTES.filter((s) => !isClosed(s)))
    for (const u of urls(segs)) {
      const by = closedBy(u);
      if (by.length) closed.push(`${u}  (/${segs.join("/")}) by ${by.join(", ")}`);
    }
  assert.deepEqual(closed, [], "closed to crawlers");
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
