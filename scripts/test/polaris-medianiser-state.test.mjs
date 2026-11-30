// Polaris's medianiser prices by their live oracles (rails-ops ui-jobs 921):
// the state decoded from askOracle() and the three slots' isLive, where those
// reads sit in the multicalls, and every receipt and note that names a
// medianiser in the median, first-live, last-accepted and unknown states.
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

const { decodeMedianiserState, positionStateOffsets, boardStateOffsets, MEDIANISER_STATE_CALLS } = await import(
  ROOT + "lib/polaris/medianiser-state.ts"
);
const { polarisXauNote } = await import(ROOT + "lib/polaris/price-notes.ts");
const { liveMedianiserProv, livePethInDebtProv } = await import(ROOT + "lib/polaris/live-provenance.ts");
const { polarisDebtUsd } = await import(ROOT + "lib/polaris/usd-receipt.ts");
const { polarisUsdSourceNote } = await import(ROOT + "lib/polaris/usd-source-note.ts");

const okRes = (result) => ({ status: "success", result });
const fail = { status: "failure", error: new Error("reverted") };
const slot = (live) => okRes([BigInt(172800), "0x1fb6C105bF4CB26081fECbF5b09AE4E1921DD88e", 8, live]);
const reads = (ask, ...live) => [okRes(ask), ...live.map(slot)];
const BLOCK = 9_123_456;
const NO_LIVE = "none of its oracles is live";
const LAST = "the XAU/USD medianiser's last accepted price";
const STATES = ["median", "first-of-two", "first-of-one", "fallback", null, undefined];

test("the state: median with three live, first with one or two, fallback with none, null when unknown", () => {
  assert.equal(decodeMedianiserState(reads(true, true, true, true)), "median");
  assert.equal(decodeMedianiserState(reads(true, false, true, true)), "first-of-two");
  assert.equal(decodeMedianiserState(reads(true, true, false, false)), "first-of-one");
  assert.equal(decodeMedianiserState(reads(true, false, false, false)), "fallback");
  // askOracle off: the medianiser answers adminPrice, so no claim.
  assert.equal(decodeMedianiserState(reads(false, false, false, false)), null);
  assert.equal(decodeMedianiserState([fail, slot(false), slot(false), slot(false)]), null);
  assert.equal(decodeMedianiserState([okRes(true), slot(false), fail, slot(false)]), null);
  assert.equal(decodeMedianiserState(reads(true, false, false)), null);
  assert.equal(decodeMedianiserState([undefined, undefined, undefined, undefined]), null);
  assert.equal(decodeMedianiserState([]), null);
});

test("the index arithmetic: the state reads sit after the price calls, and after both markets on the board", () => {
  assert.equal(MEDIANISER_STATE_CALLS, 4);
  // One CDP: 9 CDP getters + 7 market getters + ownerOf, then 5 price calls.
  assert.deepEqual(positionStateOffsets(17, 5, true), { eth: 22, xau: 26 });
  assert.deepEqual(positionStateOffsets(17, 5, false), { eth: 22, xau: null });
  // A sixth price call moves both.
  assert.deepEqual(positionStateOffsets(17, 6, true), { eth: 23, xau: 27 });
  // The board: per market 9 board getters + 2 pool reads + 5 price calls.
  assert.deepEqual(boardStateOffsets([16, 16]), { starts: [0, 16], eth: 32, xau: 36 });
  assert.deepEqual(boardStateOffsets([16, 17]), { starts: [0, 16], eth: 33, xau: 37 });
  // A simulated board answer decodes each medianiser from its own slice.
  const layout = boardStateOffsets([16, 16]);
  const res = [
    ...Array.from({ length: 32 }, () => okRes(BigInt(1))),
    ...reads(true, true, false, false),
    ...reads(true, false, false, false),
  ];
  const at = (i) => res.slice(i, i + MEDIANISER_STATE_CALLS);
  assert.equal(decodeMedianiserState(at(layout.eth)), "first-of-one");
  assert.equal(decodeMedianiserState(at(layout.xau)), "fallback");
});

test("the gold price note: the last accepted price in the fallback, previewExternalPrice() otherwise", () => {
  assert.equal(
    polarisXauNote(BLOCK, "fallback"),
    `XAU/USD, the medianiser's last accepted price, at block 9,123,456, as ${NO_LIVE}`,
  );
  for (const state of ["median", "first-of-one", "first-of-two", null, undefined])
    assert.equal(polarisXauNote(BLOCK, state), "XAU/USD, the medianiser's previewExternalPrice(), at block 9,123,456");
});

test("both medianisers' receipts: a median only with three live, the first live oracle with one or two, the last accepted price with none", () => {
  for (const which of ["eth", "xau"]) {
    const sum = (state) => liveMedianiserProv(which, true, BLOCK, state).summary;
    assert.match(sum("median"), /All three of its oracles are live, so it answers their median\./);
    assert.match(sum("first-of-two"), /Two of its oracles are live, so it answers the first of them\./);
    assert.match(sum("first-of-one"), /One of its oracles is live, so it answers that oracle's price\./);
    assert.match(sum("fallback"), /None of its oracles is live, so it answers the last price it accepted\./);
    for (const state of [null, undefined])
      assert.doesNotMatch(sum(state), /\bmedian\b|oracles are|oracle is|accepted/i);
    for (const state of STATES) {
      const p = liveMedianiserProv(which, true, BLOCK, state);
      if (state !== "median") assert.doesNotMatch(p.summary, /\bmedian\b/);
      assert.doesNotMatch(p.summary, /lastGoodPrice|fallback price| own /);
      assert.match(p.summary, /previewExternalPrice\(\) at block 9,123,456/);
      if (state === "fallback") assert.match(p.via, / · oracles\(0\.\.2\)\.isLive: false, false, false$/);
      else assert.doesNotMatch(p.via, /isLive/);
    }
  }
  assert.equal(
    liveMedianiserProv("xau", true, BLOCK, "fallback").summary,
    "Gold in USD — the XAU/USD medianiser's previewExternalPrice() at block 9,123,456. None of its oracles is live, so it answers the last price it accepted. A testnet price: a test figure, not the market.",
  );
  assert.equal(
    liveMedianiserProv("eth", true, BLOCK, "first-of-one").summary,
    "ETH in USD — the ETH/USD medianiser's previewExternalPrice() at block 9,123,456 (the view twin of getExternalPrice()). One of its oracles is live, so it answers that oracle's price. A testnet price: a test figure, not the market.",
  );
  assert.equal(
    liveMedianiserProv("eth", true, BLOCK, null).summary,
    "ETH in USD — the ETH/USD medianiser's previewExternalPrice() at block 9,123,456 (the view twin of getExternalPrice()). A testnet price: a test figure, not the market.",
  );
});

test("the GOLDp feed receipt's XAU/USD input names the last accepted price only in the fallback", () => {
  const xau = (state) => livePethInDebtProv("goldp", true, BLOCK, state).inputs.find((i) => i.label === "XAU/USD").note;
  assert.equal(xau("fallback"), `${LAST}, as ${NO_LIVE}`);
  for (const state of ["median", "first-of-one", "first-of-two", null, undefined])
    assert.equal(xau(state), "the XAU/USD medianiser's previewExternalPrice()");
});

test("GOLDp debt in USD names the last accepted price in its price row", () => {
  const note = (xauState) =>
    polarisDebtUsd({
      market: "goldp",
      debt: 1.5,
      xauUsd: 3820.145319,
      xauState,
      block: BLOCK,
      via: "",
    }).prov.inputs.find((i) => i.label === "GOLDp price").note;
  assert.equal(note("fallback"), `XAU/USD, the medianiser's last accepted price, at block 9,123,456, as ${NO_LIVE}`);
  assert.match(note("median"), /previewExternalPrice\(\), at block 9,123,456$/);
});

test("the listing's source line names the last accepted price when the GOLDp row carries it", () => {
  const usd = {
    prices: [
      { market: "usdp", block: 100, timestamp: 1, source: "x", debtUnitUsd: 1, collUnitUsd: 3000 },
      { market: "goldp", block: 100, timestamp: 1, source: "x", debtUnitUsd: 3820.14531916, collUnitUsd: 3000 },
    ],
    unpricedMarkets: [],
  };
  const plain = "At the Polaris oracle, block 100.";
  assert.equal(
    polarisUsdSourceNote(usd, { usd: 3820.14531916, fallback: true }),
    `${plain} GOLDp is valued at ${LAST}, as ${NO_LIVE}.`,
  );
  assert.equal(polarisUsdSourceNote(usd, { usd: 3820.14531916, fallback: false }), plain);
  assert.equal(polarisUsdSourceNote(usd, { usd: 3900, fallback: true }), plain);
  assert.equal(polarisUsdSourceNote(usd, { usd: null, fallback: null }), plain);
  assert.equal(polarisUsdSourceNote(usd), plain);
});
