// A Compound V2 account's life added up by rails-server, as the page's overview
// and Explanation read it (lib/compound-v2/flow-totals.ts).
// scripts/verify/fixtures/compound-v2-values.json is byte-identical to rails-server
// api/src/services/fixtures/compound-v2-values.json, whose figures are this page's;
// each repo's test holds it to one hash. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const raw = readFileSync(new URL("../verify/fixtures/compound-v2-values.json", import.meta.url));
const lives = JSON.parse(raw);
const m = await import("../../lib/compound-v2/flow-totals.ts");
const { fetchCompoundV2Totals } = await import("../../lib/api/fetch-compound-v2-daily.ts");

/** A life's figures in the answer's shape. The fixture gives a peak's price
 *  neither its block nor its source: `source` does. */
function answer({ page, rows }, source = { block: 14_600_000, store: 1 }) {
  const { lines, life, peakValues, stories, tokenPeaks } = page;
  const side = (p) => ({
    peak: p && {
      ...p,
      rows: p.rows.map(([k, b, usd, day, grown]) => [k, b, usd, day, source.block, source.store, grown]),
    },
    unpriced: [],
  });
  return {
    lines: Object.entries(lines).map(([k, usd]) => [...k.split("|"), 1, usd, 1, 0]),
    priced: { own: rows.length, nearest: 0, none: 0 },
    ethEra: 0,
    life,
    peaks: Object.entries(tokenPeaks).map(([k, [supply, debt]]) => [k, supply, debt]),
    peakValues: life.to == null ? null : { collateral: side(peakValues.collateral), debt: side(peakValues.debt) },
    collateralHigh: peakValues.collateral.usd,
    stories,
  };
}
const [open, closed, , liquidated] = lives;

test("the lives are rails-server's", () => {
  assert.equal(
    createHash("sha256").update(raw).digest("hex"),
    "d9dd0a9e429fc26c0e761fe9cd313cb0583514caf71b6b67738d86a2a6d478e2",
  );
});

test("a closed side's best day keeps each balance's growth and each price's source", () => {
  const day = m.compoundV2TotalsPeaks(answer(closed));
  const { collateral, debt } = day;
  assert.equal(collateral.peak.usd, closed.page.peakValues.collateral.usd);
  assert.deepEqual(collateral.peak.rows, [
    {
      side: "collateral",
      symbol: "ETH",
      asset: "eth",
      amount: 2.0029748761138304,
      usd: 5808.63,
      priced: { day: 19110, series: true, price: 2900, block: 14_600_000 },
      grown: {
        recorded: 1.999999999956,
        recordedDay: 19108,
        anchor: 0.02065,
        index: 0.020680715596330276,
        indexDay: 19112,
        basis: "ctoken-rows",
      },
    },
  ]);
  const sum = debt.peak.rows.reduce((s, r) => Math.round((s + r.usd) * 100) / 100, 0);
  assert.equal(sum, debt.peak.usd, "the receipt's rows add up to the figure");
  assert.ok(collateral.stated && debt.stated);
  const own = m.compoundV2TotalsPeaks(answer(closed, { block: 0, store: 0 })).collateral.peak.rows[0].priced;
  assert.deepEqual(own, { day: 19110, series: false, price: 2900, block: null }, "an event's own price");
  assert.equal(m.compoundV2TotalsPeaks(answer(open)), null, "an open account has none");
});

test("a side never held is not stated, and one with no rate is", () => {
  const t = answer(closed);
  const none = { peak: null, unpriced: [] };
  const of = (peaks) => m.compoundV2TotalsPeaks({ ...t, peaks, peakValues: { collateral: none, debt: none } });
  assert.deepEqual([of([["eth", "5", "0"]]).collateral.stated, of([["eth", "5", "0"]]).debt.stated], [true, false]);
  assert.equal(of([["eth", null, "0"]]).collateral.stated, true);
});

test("a reopened account's peaks are since it was last opened, where the backend has them", () => {
  const t = answer(closed);
  const none = { peak: null, unpriced: [] };
  const line = (market, amount) => ({ market, symbol: market, decimals: 0, amount, amountRaw: String(amount) });
  const lines = [line("eth", 9), line("dai", 8)];
  const amounts = (over) => m.compoundV2PeakLines({ ...t, ...over }, lines, "supply").map((l) => [l.market, l.amount]);
  const peaks = [
    ["eth", "9", "0"],
    ["dai", "8", "0"],
  ];
  const last = (rows) => ({ peaks: rows, peakValues: { collateral: none, debt: none } });
  assert.deepEqual(
    amounts({ peaks, lastLifePeaks: last([["eth", "3", "0"]]) }),
    [["eth", 3]],
    "the markets it then held",
  );
  // Not reopened, a backend that does not say, a supply with no rate, no market
  // and no dollars: amounts and dollars stay the whole history's together.
  const short = [last([["eth", null, "0"]]), last([]), { peaks: [["eth", "3", "0"]], peakValues: null }];
  for (const lastLifePeaks of [null, undefined, ...short]) {
    assert.deepEqual(amounts({ peaks, lastLifePeaks }), [
      ["eth", 9],
      ["dai", 8],
    ]);
    assert.equal(
      m.compoundV2TotalsPeaks({ ...t, lastLifePeaks }).collateral.peak.usd,
      closed.page.peakValues.collateral.usd,
    );
  }
  assert.equal(m.compoundV2TotalsPeaks({ ...t, lastLifePeaks: last([["eth", "3", "0"]]) }).collateral.peak, null);
  const once = { life: { ...t.life, reopened: false }, lastLifePeaks: last([["eth", "3", "0"]]) };
  assert.equal(m.compoundV2LastPeaks({ ...t, ...once }), null, "the life told is the peaks'");
});

test("each market's peak keeps its last unit", () => {
  const got = m.compoundV2TotalsBalances(answer(closed)).get("eth");
  assert.deepEqual(got, { supply: BigInt("2003002421263440000"), debt: BigInt(0) });
  assert.equal(m.compoundV2TotalsBalances({ peaks: [["eth", null, "0"]] }).get("eth").supply, null);
});

test("a life's figure with no price behind it says so", () => {
  const t = answer(closed);
  assert.equal(m.compoundV2TotalsLife(t).earned, closed.page.life.earned);
  assert.equal(m.compoundV2TotalsLife({ ...t, life: { ...t.life, earned: null } }).earned, "unpriced");
  assert.equal(m.compoundV2TotalsLife({ ...t, life: null }), null);
});

test("a liquidation's story carries what the owner borrowed before paying off the rest", () => {
  assert.deepEqual(m.compoundV2TotalsStories(answer(liquidated))[0], {
    at: 1690090000,
    symbol: "DAI",
    repaid: 4000,
    debtBefore: 9001.5,
    ownerRepaidRest: { amount: 5102.4, afterSeconds: 5000, borrowedSince: 250.5 },
  });
});

test("the totals add up each side's inflows, leaving out one with no price; none priced is no figure", () => {
  const t = answer(closed);
  const o = { borrower: true, txs: 9, now: { usd: 0, unpriced: [] }, words: {} };
  const got = m.compoundV2TotalsData(t, o);
  assert.deepEqual([got.deposited, got.borrowed, got.txs, got.turnover], ["$10K", "$4.1K", 9, null]);
  // What each total holds, by its lines (came-in-words.ts).
  const words = (lines) => m.compoundV2TotalsData({ ...t, lines }, o).cameIn;
  assert.deepEqual(got.cameIn, words(t.lines));
  const of = (l, usd) => [l, "eth", "1", usd, 1, 0];
  assert.deepEqual(words([of("supplied", 5), of("received", 0), of("borrowed", 5), of("accrued", 1)]), {
    collateral: { word: "Supplied" },
    debt: { word: "Borrowed", with: "interest" },
  });
  assert.deepEqual(words([of("received", 5)]).collateral, { word: "Received" });
  assert.notEqual(m.compoundV2TotalsData({ ...t, collateralHigh: 2000 }, o).turnover, null);
  const gap = (n) => t.lines.map((l) => [...l.slice(0, 4), 2, n]);
  assert.deepEqual([got.depositedLeft, got.borrowedLeft], [undefined, undefined]);
  const some = m.compoundV2TotalsData({ ...t, lines: gap(1) }, o);
  assert.equal(some.deposited, "$10K");
  assert.match(some.depositedLeft, /^\d+ \w+ events? .*with no price left out$/);
  const over = m.compoundV2TotalsData({ ...t, collateralHigh: 2000, lines: gap(1) }, o);
  assert.equal(over.turnover, null, "worked out from the deposits, it is not stated");
  assert.match(over.turnoverWhy, /a deposit with no price is left out/);
  assert.equal(m.compoundV2TotalsData({ ...t, lines: gap(2) }, o).deposited, "—");
  assert.equal(m.compoundV2TotalsData(t, { ...o, borrower: false }).borrowed, null);
});

test("the turnover waits for what the collateral is worth today, and names a market with no price", () => {
  const t = { ...answer(closed), collateralHigh: 2000 };
  const of = (live) =>
    m.compoundV2TotalsData(t, {
      borrower: true,
      txs: 9,
      now: m.collateralNow(live, (k) => k.toUpperCase()),
      words: {},
    });
  const eth = { supply: 1, price: 2500 };
  assert.notEqual(of({ eth }).turnover, null);
  assert.equal(of({ eth }).turnoverWhy, undefined);
  assert.equal(of(null).turnover, null);
  assert.equal(
    of(null).turnoverWhy,
    "How many times it turned over is not stated: today’s balances have not been read.",
  );
  const gap = of({ eth, fei: { supply: 9, price: null }, zrx: { supply: 0, price: null } });
  assert.equal(gap.turnover, null);
  assert.equal(gap.turnoverWhy, "How many times it turned over is not stated: FEI has no price today.");
});

/** The page's read of the totals, where the server answers so. */
async function readOf(t, answers) {
  t.mock.method(globalThis, "fetch", answers);
  return fetchCompoundV2Totals("0xaa");
}

test("a server without the totals, or with older ones, sends the page to the history", async (t) => {
  for (const status of [404, 400])
    assert.equal(await readOf(t, async () => new Response("{}", { status })), null, `${status}`);
  const older = { ...answer(closed), peaks: [["eth", 2.003, 0]] };
  assert.equal(await readOf(t, async () => Response.json(older)), null, "peaks in numbers");
  const now = answer(closed);
  assert.deepEqual(await readOf(t, async () => Response.json(now)), JSON.parse(JSON.stringify(now)));
});

test("a server that fails leaves the totals unread, to be asked for again", async (t) => {
  await assert.rejects(
    readOf(t, async () => new Response("{}", { status: 500 })),
    /totals were not read: 500/,
  );
});

test("a server that asks for a wait to the end leaves the totals still to come", async (t) => {
  const later = () => new Response("{}", { status: 429, headers: { "Retry-After": "3600" } });
  await assert.rejects(
    readOf(t, async () => later()),
    (err) => err.name === "ReadLater" && err.long,
  );
});
