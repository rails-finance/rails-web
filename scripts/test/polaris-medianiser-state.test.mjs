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
const { polarisXauNote, polarisPethUsdNote, polarisHeadFallbackNote, polarisStoredFallbackNote } = await import(
  ROOT + "lib/polaris/price-notes.ts"
);
const { liveMedianiserProv, livePethInDebtProv } = await import(ROOT + "lib/polaris/live-provenance.ts");
const { polarisDebtUsd, polarisPethUsd } = await import(ROOT + "lib/polaris/usd-receipt.ts");
const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
const { polarisPositionCalls, polarisBoardCalls } = await import(ROOT + "lib/sources/chain/polaris-calls.ts");
const { polarisUsdSourceNote } = await import(ROOT + "lib/polaris/usd-source-note.ts");

const okRes = (result) => ({ status: "success", result });
const fail = { status: "failure", error: new Error("reverted") };
const slot = (live) => okRes([BigInt(172800), "0x1fb6C105bF4CB26081fECbF5b09AE4E1921DD88e", 8, live]);
const reads = (ask, ...live) => [okRes(ask), ...live.map(slot)];
const BLOCK = 9_123_456;
const NO_LIVE = "none of the medianiser's oracles is flagged live";
const LAST = "the XAU/USD medianiser's last accepted price";
const LAST_ETH = "the ETH/USD medianiser's last accepted price";
const NOT_FALLBACK = ["median", "first-of-one", "first-of-two", null, undefined];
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

test("the offsets tie to the arrays the reads send: the last state read ends each multicall", () => {
  for (const market of ["usdp", "goldp"]) {
    const c = polarisPositionCalls(POLARIS_2026_08, market, BigInt(7));
    const end = (c.state.xau ?? c.state.eth) + MEDIANISER_STATE_CALLS;
    assert.equal(end, c.contracts.length, market);
    for (const [at, medianiser] of [
      [c.state.eth, "0x1cbc98793da57bb3ec659058434870fae89532de"],
      ...(c.state.xau != null ? [[c.state.xau, "0x331ed8031be714d2b43df97f31542d89dc5df50e"]] : []),
    ]) {
      assert.equal(c.contracts[at].functionName, "askOracle");
      assert.deepEqual(
        c.contracts.slice(at + 1, at + 4).map((x) => [x.functionName, Number(x.args[0])]),
        [
          ["oracles", 0],
          ["oracles", 1],
          ["oracles", 2],
        ],
      );
      for (const x of c.contracts.slice(at, at + 4)) assert.equal(x.address.toLowerCase(), medianiser);
    }
    assert.equal(c.contracts[c.price].functionName, "previewPrice");
    assert.equal(c.contracts[c.price + 3].address.toLowerCase(), "0x1cbc98793da57bb3ec659058434870fae89532de");
    assert.equal(c.contracts[c.price + 4].address.toLowerCase(), "0x331ed8031be714d2b43df97f31542d89dc5df50e");
  }
  assert.equal(polarisPositionCalls(POLARIS_2026_08, "usdp", BigInt(7)).state.xau, null);
  const b = polarisBoardCalls(POLARIS_2026_08);
  assert.equal(b.layout.xau + MEDIANISER_STATE_CALLS, b.contracts.length);
  assert.equal(b.layout.eth + MEDIANISER_STATE_CALLS, b.layout.xau);
  assert.equal(b.contracts[b.layout.eth].address.toLowerCase(), "0x1cbc98793da57bb3ec659058434870fae89532de");
  assert.equal(b.contracts[b.layout.xau].address.toLowerCase(), "0x331ed8031be714d2b43df97f31542d89dc5df50e");
  for (const at of [b.layout.eth, b.layout.xau]) assert.equal(b.contracts[at].functionName, "askOracle");
  // Each market's block starts with its first board getter.
  for (const start of b.layout.starts) assert.equal(b.contracts[start].functionName, "getInterestRate");
});

test("the gold price note: the last accepted price in the fallback, previewExternalPrice() otherwise", () => {
  assert.equal(
    polarisXauNote(BLOCK, "fallback"),
    `XAU/USD, the medianiser's last accepted price, at block 9,123,456; ${NO_LIVE}`,
  );
  for (const state of NOT_FALLBACK)
    assert.equal(polarisXauNote(BLOCK, state), "XAU/USD, the medianiser's previewExternalPrice(), at block 9,123,456");
});

test("both medianisers' receipts state how many oracles are flagged live, and what it answers only with none", () => {
  for (const which of ["eth", "xau"]) {
    const sum = (state) => liveMedianiserProv(POLARIS_2026_08, which, true, BLOCK, state).summary;
    assert.match(sum("median"), /\. All three of its oracles are flagged live\. A testnet price/);
    assert.match(sum("first-of-two"), /\. Two of its three oracles are flagged live\. A testnet price/);
    assert.match(sum("first-of-one"), /\. One of its three oracles is flagged live\. A testnet price/);
    assert.match(
      sum("fallback"),
      /\. None of its oracles is flagged live, so it answers its last accepted price\. A testnet price/,
    );
    for (const state of [null, undefined]) assert.doesNotMatch(sum(state), /flagged|\bmedian\b|accepted/i);
    for (const state of STATES) {
      const p = liveMedianiserProv(POLARIS_2026_08, which, true, BLOCK, state);
      // No state claims which feed answers: the flag is configuration.
      assert.doesNotMatch(p.summary, /\bmedian\b|answers their|first of them|that oracle's price/);
      assert.doesNotMatch(p.summary, /lastGoodPrice|fallback price| own /);
      assert.match(p.summary, /previewExternalPrice\(\) at block 9,123,456/);
      if (state === "fallback") assert.match(p.via, / · oracles\(0\.\.2\)\.isLive: false, false, false$/);
      else assert.doesNotMatch(p.via, /isLive/);
    }
  }
  assert.equal(
    liveMedianiserProv(POLARIS_2026_08, "xau", true, BLOCK, "fallback").summary,
    "Gold in USD — the XAU/USD medianiser's previewExternalPrice() at block 9,123,456. None of its oracles is flagged live, so it answers its last accepted price. A testnet price: a test figure, not the market.",
  );
  assert.equal(
    liveMedianiserProv(POLARIS_2026_08, "eth", true, BLOCK, "first-of-one").summary,
    "ETH in USD — the ETH/USD medianiser's previewExternalPrice() at block 9,123,456 (the view twin of getExternalPrice()). One of its three oracles is flagged live. A testnet price: a test figure, not the market.",
  );
  assert.equal(
    liveMedianiserProv(POLARIS_2026_08, "eth", true, BLOCK, null).summary,
    "ETH in USD — the ETH/USD medianiser's previewExternalPrice() at block 9,123,456 (the view twin of getExternalPrice()). A testnet price: a test figure, not the market.",
  );
});

test("the feed receipt's medianiser inputs name the last accepted price only in the fallback, ETH and XAU each", () => {
  const input = (label, xauState, ethState) =>
    livePethInDebtProv(POLARIS_2026_08, "goldp", true, BLOCK, xauState, ethState).inputs.find((i) => i.label === label)
      .note;
  assert.equal(input("XAU/USD", "fallback", "first-of-one"), `${LAST}; ${NO_LIVE}`);
  assert.equal(input("ETH/USD", "fallback", "first-of-one"), "the ETH/USD medianiser's previewExternalPrice()");
  assert.equal(input("ETH/USD", "median", "fallback"), `${LAST_ETH}; ${NO_LIVE}`);
  assert.equal(input("XAU/USD", "median", "fallback"), "the XAU/USD medianiser's previewExternalPrice()");
  for (const state of NOT_FALLBACK) {
    assert.equal(input("XAU/USD", state, state), "the XAU/USD medianiser's previewExternalPrice()");
    assert.equal(input("ETH/USD", state, state), "the ETH/USD medianiser's previewExternalPrice()");
  }
  const usdpEth = livePethInDebtProv(POLARIS_2026_08, "usdp", true, BLOCK, null, "fallback").inputs.find(
    (i) => i.label === "ETH/USD",
  );
  assert.equal(usdpEth.note, `${LAST_ETH}; ${NO_LIVE}`);
});

test("pETH in dollars names ETH/USD's last accepted price in the fallback", () => {
  const note = (ethState) => polarisPethUsdNote({ curve: 2.845679, ethUsd: 1656.22, block: BLOCK, ethState });
  assert.equal(
    note("fallback"),
    `2.845679 ETH (the bonding curve's currentPrice(), pETH in ETH) × $1,656.22 (ETH/USD, the medianiser's last accepted price), at block 9,123,456; ${NO_LIVE}`,
  );
  for (const state of NOT_FALLBACK)
    assert.equal(
      note(state),
      "2.845679 ETH (the bonding curve's currentPrice(), pETH in ETH) × $1,656.22 (ETH/USD, the medianiser's previewExternalPrice()), at block 9,123,456",
    );
  const r = polarisPethUsd(POLARIS_2026_08, {
    what: "x",
    coll: 1,
    amountNote: "",
    curve: 2.845679,
    ethUsd: 1656.22,
    ethState: "fallback",
    block: BLOCK,
    via: "",
  });
  assert.equal(r.prov.inputs.find((i) => i.label === "pETH price").note, note("fallback"));
});

test("since-last-touch appends the last accepted price to the leg's note, ETH and XAU each", () => {
  assert.equal(polarisHeadFallbackNote("xau", "fallback"), `; at the head block it is ${LAST}; ${NO_LIVE}`);
  assert.equal(polarisHeadFallbackNote("eth", "fallback"), `; at the head block it is ${LAST_ETH}; ${NO_LIVE}`);
  for (const state of NOT_FALLBACK) {
    assert.equal(polarisHeadFallbackNote("xau", state), "");
    assert.equal(polarisHeadFallbackNote("eth", state), "");
  }
});

test("GOLDp debt in USD names the last accepted price in its price row", () => {
  const note = (xauState) =>
    polarisDebtUsd(POLARIS_2026_08, {
      market: "goldp",
      debt: 1.5,
      xauUsd: 3820.145319,
      xauState,
      block: BLOCK,
      via: "",
    }).prov.inputs.find((i) => i.label === "GOLDp price").note;
  assert.equal(note("fallback"), `XAU/USD, the medianiser's last accepted price, at block 9,123,456; ${NO_LIVE}`);
  assert.match(note("median"), /previewExternalPrice\(\), at block 9,123,456$/);
});

test("the listing's source line names the last accepted price when the stored GOLDp row is on it", () => {
  const at = (xau) =>
    polarisUsdSourceNote({
      prices: ["usdp", "goldp"].map((market) => ({
        market,
        block: 100,
        timestamp: 1,
        source: "x",
        debtUnitUsd: 1,
        collUnitUsd: 3000,
        live: { eth: 3, xau },
      })),
      unpricedMarkets: [],
    });
  const plain = "At the Polaris oracle, block 100.";
  assert.equal(at(0), `${plain} GOLDp is valued at ${LAST}; ${NO_LIVE}.`);
  assert.equal(at(null), `${plain} GOLDp may be valued at ${LAST}.`);
  assert.equal(at(1), plain);
  assert.equal(polarisUsdSourceNote(null), null);
});

test("a stored price's note says it is, or may be, the last accepted one", () => {
  assert.equal(polarisStoredFallbackNote("xau", 0), ` It uses ${LAST}; ${NO_LIVE}.`);
  assert.equal(polarisStoredFallbackNote("xau", null), ` It may use ${LAST}.`);
  assert.equal(polarisStoredFallbackNote("xau", 2), "");
});
