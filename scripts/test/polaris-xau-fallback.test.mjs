// Polaris's gold price while the XAU/USD medianiser answers its fallback
// (rails-ops ui-jobs 921): the flag decoded from askOracle() and the three
// slots' isLive, and every receipt and note that names the medianiser in the
// fallback, live and unknown states.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    // A directory resolves to a same-named .ts beside it, then its index.ts.
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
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

const { decodeXauFallback } = await import(ROOT + "lib/polaris/xau-fallback.ts");
const { polarisXauNote } = await import(ROOT + "lib/polaris/price-notes.ts");
const { liveMedianiserProv, livePethInDebtProv } = await import(ROOT + "lib/polaris/live-provenance.ts");
const { polarisDebtUsd } = await import(ROOT + "lib/polaris/usd-receipt.ts");
const { polarisUsdSourceNote } = await import(ROOT + "lib/polaris/usd-source-note.ts");

const okRes = (result) => ({ status: "success", result });
const fail = { status: "failure", error: new Error("reverted") };
const slot = (live) => okRes([BigInt(172800), "0x1fb6C105bF4CB26081fECbF5b09AE4E1921DD88e", 8, live]);
const BLOCK = 9_123_456;
const NO_LIVE = "none of its oracles is live";

test("the flag: true with no live slot, false with one, null when a read failed or the oracles are not asked", () => {
  assert.equal(decodeXauFallback(okRes(true), [slot(false), slot(false), slot(false)]), true);
  assert.equal(decodeXauFallback(okRes(true), [slot(false), slot(true), slot(false)]), false);
  assert.equal(decodeXauFallback(okRes(true), [slot(true), slot(true), slot(true)]), false);
  assert.equal(decodeXauFallback(fail, [slot(false), slot(false), slot(false)]), null);
  assert.equal(decodeXauFallback(okRes(true), [slot(false), fail, slot(false)]), null);
  assert.equal(decodeXauFallback(okRes(true), [slot(false), slot(false)]), null);
  assert.equal(decodeXauFallback(undefined, [undefined, undefined, undefined]), null);
  // askOracle off: the medianiser answers adminPrice, neither median nor fallback.
  assert.equal(decodeXauFallback(okRes(false), [slot(false), slot(false), slot(false)]), null);
});

test("the gold price note: the fallback while it serves, previewExternalPrice() otherwise", () => {
  assert.equal(
    polarisXauNote(BLOCK, true),
    `XAU/USD, the medianiser's fallback price (lastGoodPrice), at block 9,123,456: ${NO_LIVE}`,
  );
  for (const state of [false, null, undefined])
    assert.equal(polarisXauNote(BLOCK, state), "XAU/USD, the medianiser's previewExternalPrice(), at block 9,123,456");
});

test("the medianiser's receipt: fallback, median or neither, and the median is never claimed in the fallback", () => {
  const fb = liveMedianiserProv("xau", true, BLOCK, true);
  assert.match(
    fb.summary,
    /the XAU\/USD medianiser's fallback price \(lastGoodPrice\), which its previewExternalPrice\(\) answers at block 9,123,456: none of its oracles is live/,
  );
  assert.doesNotMatch(fb.summary, /median over/);
  assert.match(fb.via, / · oracles\(0\.\.2\)\.isLive: false, false, false$/);
  const live = liveMedianiserProv("xau", true, BLOCK, false);
  assert.match(live.summary, /the median over its configured Sepolia oracles/);
  assert.doesNotMatch(live.summary + live.via, /fallback|isLive/);
  for (const state of [null, undefined]) {
    const unknown = liveMedianiserProv("xau", true, BLOCK, state);
    assert.doesNotMatch(unknown.summary, /median over|fallback/);
    assert.match(unknown.summary, /previewExternalPrice\(\) at block 9,123,456\. A testnet price/);
  }
  // ETH/USD is not read for the flag and keeps its wording.
  assert.equal(liveMedianiserProv("eth", true, BLOCK, true).summary, liveMedianiserProv("eth", true, BLOCK).summary);
});

test("the GOLDp feed receipt's XAU/USD input says fallback only while it is one", () => {
  const xau = (state) => livePethInDebtProv("goldp", true, BLOCK, state).inputs.find((i) => i.label === "XAU/USD").note;
  assert.equal(xau(true), `the XAU/USD medianiser's fallback price (lastGoodPrice): ${NO_LIVE}`);
  for (const state of [false, null, undefined])
    assert.equal(xau(state), "the XAU/USD medianiser's previewExternalPrice()");
});

test("GOLDp debt in USD names the fallback in its price row", () => {
  const note = (xauFallback) =>
    polarisDebtUsd({
      market: "goldp",
      debt: 1.5,
      xauUsd: 3820.145319,
      xauFallback,
      block: BLOCK,
      via: "",
    }).prov.inputs.find((i) => i.label === "GOLDp price").note;
  assert.match(note(true), /fallback price \(lastGoodPrice\), at block 9,123,456: none of its oracles is live/);
  assert.match(note(false), /previewExternalPrice\(\), at block 9,123,456$/);
});

test("the listing's source line names the fallback when the GOLDp row's gold price is the fallback figure", () => {
  const usd = {
    prices: [
      { market: "usdp", block: 100, timestamp: 1, source: "x", debtUnitUsd: 1, collUnitUsd: 3000 },
      { market: "goldp", block: 100, timestamp: 1, source: "x", debtUnitUsd: 3820.14531916, collUnitUsd: 3000 },
    ],
    unpricedMarkets: [],
  };
  const fb = polarisUsdSourceNote(usd, { usd: 3820.14531916, fallback: true });
  assert.equal(
    fb,
    `At the Polaris oracle, block 100. GOLDp is valued at the price the XAU/USD medianiser serves now as its fallback (lastGoodPrice): ${NO_LIVE}.`,
  );
  assert.equal(polarisUsdSourceNote(usd, { usd: 3820.14531916, fallback: false }), "At the Polaris oracle, block 100.");
  assert.equal(polarisUsdSourceNote(usd, { usd: 3900, fallback: true }), "At the Polaris oracle, block 100.");
  assert.equal(polarisUsdSourceNote(usd, { usd: null, fallback: null }), "At the Polaris oracle, block 100.");
  assert.equal(polarisUsdSourceNote(usd), "At the Polaris oracle, block 100.");
});
