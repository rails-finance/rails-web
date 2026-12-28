// An unlaunched explorer's Assets page lists its tokens (lib/shared/protocols.ts,
// `unlaunched`: "an unlaunched explorer is a working one"), while the surfaces a
// reader finds explorers on leave it out: the asset chips' default view (the
// cards behind the search, the resolver, the Prices list and /protocols), a
// launched explorer's "Also used in", and the explorers a token's page may be
// under. Built from the static catalogs alone: a fixed empty roster, and a
// global fetch that throws, so the LlamaLend, Pendle and Morpho reads fail
// without a request leaving the process.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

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
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (spec === "next/cache")
    return { url: "data:text/javascript,export const unstable_cache = (fn) => fn;", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(spec)) return next(spec + ".js", ctx);
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

globalThis.fetch = async () => {
  throw new Error("no network in this test");
};

const { assetChips } = await import(ROOT + "lib/api/asset-explorer-chips.ts");
const { assetCards, cardLines } = await import(ROOT + "lib/shared/asset-explorer.ts");
const { canonicalExplorer, listsNotRead, protocolAssetLines } = await import(ROOT + "lib/shared/assets-by-protocol.ts");
const { ASSET_PAGE_EXPLORERS, ASSET_PAGE_ORDER, explorerCards, linkedFromAssetPages } = await import(
  ROOT + "lib/shared/asset-page-explorers.ts"
);
const { PROTOCOLS } = await import(ROOT + "lib/shared/protocols.ts");

const entry = (id) => PROTOCOLS.find((p) => p.id === id);
const UNLAUNCHED = new Set(PROTOCOLS.filter((p) => p.unlaunched).map((p) => p.id));
const FIVE = ["asymmetry", "ebisu", "frankencoin", "moonwell", "basedollar"];

// The cards as lib/api/fetch-asset-explorer-server.ts builds them, on an empty Prices list.
const view = await assetChips([]);
const list = { rows: [], day: null };
const data = {
  cards: assetCards(list, new Map(), view.chips, view.listed),
  everyCard: assetCards(list, new Map(), view.every.chips, view.every.listed),
};
const hrefOf = (id) => entry(id)?.href ?? null;
// An explorer's lines as components/assets/protocol-assets-page.tsx draws them.
const linesFor = (id) => {
  const e = entry(id);
  return protocolAssetLines(
    explorerCards(data, e),
    { id, label: e.label, href: e.href, noun: "Positions" },
    (c) => cardLines(c, [1]),
    hrefOf,
    () => null,
    linkedFromAssetPages,
  );
};

test("the five explorers are unlaunched", () => {
  for (const id of FIVE) assert.equal(entry(id)?.unlaunched, true, id);
});

test("each unlaunched explorer's Assets page lists its catalog's tokens", () => {
  for (const id of FIVE) {
    const lines = linesFor(id);
    assert.ok(lines.length > 0, `${id}: ${lines.length} lines`);
    for (const l of lines) {
      assert.ok(l.line.href.startsWith(`${entry(id).href}/assets/0x`), l.line.href);
      // Only launched explorers (and vault pages) are named or linked beside it.
      for (const ch of l.also) assert.ok(!UNLAUNCHED.has(ch.explorer), `${id} names ${ch.explorer}`);
      for (const ch of l.line.chips)
        assert.ok(ch.explorer === id || !UNLAUNCHED.has(ch.explorer), `${id}'s line carries ${ch.explorer}`);
      for (const ch of l.card.chips)
        assert.ok(ch.explorer === id || !UNLAUNCHED.has(ch.explorer), `${id}'s card carries ${ch.explorer}`);
    }
  }
  // The debt token of each Liquity fork, and ZCHF, are on their explorer's page.
  const symbols = (id) => linesFor(id).map((l) => l.card.symbol);
  assert.ok(symbols("asymmetry").includes("USDaf"), symbols("asymmetry").join(","));
  assert.ok(symbols("ebisu").includes("ebUSD"), symbols("ebisu").join(","));
  assert.ok(symbols("frankencoin").includes("ZCHF"), symbols("frankencoin").join(","));
  assert.ok(symbols("moonwell").includes("WETH"), symbols("moonwell").join(","));
});

test("Moonwell's WETH line names the launched explorers that list WETH", () => {
  const weth = linesFor("moonwell").find((l) => l.card.symbol === "WETH");
  assert.ok(
    weth.also.some((ch) => ch.explorer === "aave-v3"),
    weth.also.map((c) => c.explorer).join(","),
  );
  const aave = weth.also.find((ch) => ch.explorer === "aave-v3");
  assert.equal(aave.href, `/ethereum/aave-v3/assets/${weth.line.token}`);
});

test("the default chips and cards carry no unlaunched explorer", () => {
  for (const [key, chips] of view.chips)
    for (const ch of chips) assert.ok(!UNLAUNCHED.has(ch.explorer), `${key}: ${ch.explorer}`);
  for (const c of data.cards)
    for (const ch of c.chips) assert.ok(!UNLAUNCHED.has(ch.explorer), `${c.symbol}: ${ch.explorer}`);
  // A token only unlaunched explorers list has no card there (ebUSD, Basedollar's BD).
  const onlyUnlaunched = [...view.every.chips]
    .filter(([, chips]) => chips.length > 0 && chips.every((ch) => UNLAUNCHED.has(ch.explorer)))
    .map(([key]) => key);
  assert.ok(onlyUnlaunched.length > 0);
  const keys = new Set(data.cards.flatMap((c) => c.chains.map((x) => `${x.chain}:${x.token}`)));
  for (const key of onlyUnlaunched) assert.ok(!keys.has(key), `${key} has a card in the default view`);
  assert.ok(!data.cards.some((c) => c.symbol === "ebUSD"));
  // The every view keeps them.
  const every = new Set([...view.every.chips.values()].flat().map((ch) => ch.explorer));
  for (const id of FIVE) assert.ok(every.has(id), id);
});

test("a launched explorer's Also used in leaves unlaunched explorers out", () => {
  for (const id of ["aave-v3", "morpho", "spark"]) {
    const lines = linesFor(id);
    assert.ok(lines.length > 0, id);
    for (const l of lines)
      for (const ch of l.also) assert.ok(!UNLAUNCHED.has(ch.explorer), `${id} ${l.card.symbol}: ${ch.explorer}`);
  }
  // WETH: Moonwell lists it, Aave V3's line does not name it.
  const weth = linesFor("aave-v3").find((l) => l.card.symbol === "WETH");
  assert.ok(weth);
  assert.ok(!weth.also.some((ch) => ch.explorer === "moonwell"));
});

test("a token's page is never resolved or made canonical under an unlaunched explorer", () => {
  assert.ok(ASSET_PAGE_ORDER.length > 0);
  for (const p of ASSET_PAGE_EXPLORERS) assert.notEqual(p.unlaunched, true, p.id);
  for (const id of FIVE) assert.ok(!ASSET_PAGE_ORDER.includes(id), id);
  // Even over the every view's chips the first explorer is a launched one, or none.
  for (const c of data.everyCard)
    for (const x of c.chains) {
      const id = canonicalExplorer(c.chips, x.chain, ASSET_PAGE_ORDER);
      if (id) assert.ok(!UNLAUNCHED.has(id), `${c.symbol}: ${id}`);
    }
  const ebusd = data.everyCard.find((c) => c.symbol === "ebUSD");
  assert.ok(ebusd.chips.some((ch) => ch.explorer === "ebisu"));
  assert.equal(canonicalExplorer(ebusd.chips, 1, ASSET_PAGE_ORDER), null);
});

test("a list that was not read is named, on its page and beside the chain's other explorers", async () => {
  assert.deepEqual(view.unread, ["llamalend", "pendle", "morpho", "morpho-base"]);
  assert.deepEqual((await assetChips([], { llama: [], pendle: [], morpho: null })).unread, ["morpho", "morpho-base"]);
  const said = (id, unread = view.unread) => listsNotRead(unread, entry(id), PROTOCOLS);
  assert.equal(
    said("maple"),
    "LlamaLend\u2019s and Pendle\u2019s assets could not be read just now, so LlamaLend and Pendle may be missing from \u201cAlso used in\u201d.",
  );
  assert.equal(
    said("morpho", ["pendle", "morpho", "morpho-base"]),
    "Morpho Blue\u2019s assets could not be read just now, so some may be missing below. Pendle\u2019s assets could not be read just now, so Pendle may be missing from \u201cAlso used in\u201d.",
  );
  assert.equal(said("maple", ["morpho", "morpho-base"]), null);
  assert.equal(said("aave-v3-base"), null, "neither is on Base");
  assert.equal(said("maple", []), null);
});
