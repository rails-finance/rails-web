// What a SparkLend account's page states above its strip
// (components/protocol/spark/spark-account-notice.tsx), over the props
// app/(app)/ethereum/spark/[wallet]/position-view.tsx derives: the route's
// answer named by nameSparkAnswer, and the listing view through viewFromSummary
// and sparkViewWithLiveRead. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SPARK = JSON.parse(readFileSync(join(ROOT, "scripts/fixtures/liquidation-next-aave/spark-0x79af.json"), "utf8"));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
const { toModule } = createRequire(import.meta.url)("../yaml-loader.cjs");

const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const CBBTC = "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf";
const SYMBOLS = { [USDC]: ["USDC", 6], [CBBTC]: ["cbBTC", 8] };

mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/spark-account-notice-"));
let P;
try {
  const out = join(dir, "p.mjs");
  const metaStub = `
    const S = ${JSON.stringify(SYMBOLS)};
    const meta = (as) => new Map(as.map((a) => [a.toLowerCase(), { symbol: S[a.toLowerCase()]?.[0] ?? "?", decimals: S[a.toLowerCase()]?.[1] ?? 18 }]));
    export async function resolveV3Tokens(as) { return meta(as); }
    export async function resolveErc20Meta(as) { return meta(as); }
    export function assertDecimalsRead() {}
    export function decimalsUnreadFlag() { return {}; }
    export function erc20NameOf() { return undefined; }
  `;
  await esbuild.build({
    stdin: {
      contents: [
        'export { SparkAccountNotice } from "@/components/protocol/spark/spark-account-notice";',
        'export { viewFromSummary } from "@/components/protocol/spark/spark-position-card";',
        'export { sparkPastText } from "@/lib/spark/past-line";',
        'export { sparkEndedByTransfer } from "@/lib/spark/ending";',
        'export { SPARK_WORDS } from "@/lib/spark/event-templates";',
        'export { SPARK_TREASURY, SPARK_WETH_GATEWAY } from "@/lib/spark/flows-timeline";',
        'export { nameSparkAnswer } from "@/lib/sources/api/aave-v3-position-head";',
        'export { sparkViewWithLiveRead } from "@/lib/spark/chain-position-view";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
      {
        name: "stubs",
        setup: (b) => {
          b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "stub" }));
          b.onResolve({ filter: /^@\/lib\/sources\/chain\/(aave-v3-tokens|erc20-meta)$/ }, (a) => ({
            path: a.path,
            namespace: "stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({
            contents: a.path === "server-only" ? "" : metaStub,
            loader: "js",
          }));
        },
      },
      {
        name: "content-yaml",
        setup: (b) =>
          b.onLoad({ filter: /\.yaml$/ }, (a) => ({ contents: toModule(readFileSync(a.path, "utf8")), loader: "js" })),
      },
    ],
    logLevel: "silent",
  });
  P = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const React = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const h = React.createElement;
const text = (html) =>
  html
    // A tip's name for screen readers is not on the face.
    .replace(/<span class="sr-only" data-prov-hidden="">[^<]*<\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ");

// ── The page's props, derived as the page derives them ───────────────────────

/** Oracle prices implied by the live answer: its one cbBTC unit (1 sat) and
 *  its USDC debt are each side's whole total. */
const PRICES = {
  [CBBTC]: SPARK.totalCollateralUsd / 1e-8,
  [USDC]: SPARK.totalDebtUsd / 0.000648,
};
const amount = (raw, addr) => Number(raw) / 10 ** SYMBOLS[addr][1];
const reserveAmounts = (rs, side) =>
  rs
    .filter((r) => r[side] !== "0")
    .map((r) => ({
      symbol: SYMBOLS[r.address][0],
      address: r.address,
      decimals: SYMBOLS[r.address][1],
      amount: amount(r[side], r.address),
      amountRaw: r[side],
      balanceSource: "reduced",
    }));
/** A stand-in for the listing row the page reads (fetchSparkPositions): its
 *  balances and prices are built from the fixture, its other fields are
 *  illustrative. `over` replaces fields. */
const summaryOf = (raw, over = {}) => ({
  wallet: raw.wallet,
  status: "open",
  supplies: reserveAmounts(raw.reserves, "supplyBalanceRaw"),
  borrows: reserveAmounts(raw.reserves, "debtBalanceRaw"),
  peakSupplies: [],
  peakBorrows: [],
  supplyCount: 2,
  borrowCount: 2,
  liquidationCount: 0,
  lastActivityAt: 1763309520,
  lastBlockNumber: raw.blockNumber - 1000,
  lastTxHash: null,
  txCount: 6,
  priceByAddress: PRICES,
  priceBlock: raw.blockNumber,
  chainHfStale: true,
  ...over,
});
/** The notice's props for an open account, as position-view.tsx derives them. */
async function pageProps(raw, summaryOver = {}) {
  const { _capture, ...answer } = raw;
  const chain = await P.nameSparkAnswer(answer);
  return { chain, view: P.sparkViewWithLiveRead(P.viewFromSummary(summaryOf(answer, summaryOver)), chain) };
}
const notice = (props) => renderToStaticMarkup(h(P.SparkAccountNotice, props));

/** A non-dust account derived from the live answer: about $50k of cbBTC at the
 *  answer's oracle price, USDC debt set for health factor `hf`. */
const derivedAt = (hf) => {
  const cbbtcRaw = "84710000"; // 0.8471 cbBTC
  const coll = amount(cbbtcRaw, CBBTC) * PRICES[CBBTC];
  const debtRaw = String(Math.round(((coll * SPARK.avgLiquidationThreshold) / hf) * 1e6));
  const debt = amount(debtRaw, USDC) * PRICES[USDC];
  return {
    ...SPARK,
    healthFactor: (coll * SPARK.avgLiquidationThreshold) / debt,
    totalCollateralUsd: coll,
    totalDebtUsd: debt,
    availableBorrowsUsd: Math.max(0, coll * SPARK.ltv - debt),
    reserves: SPARK.reserves.map((r) =>
      r.address === CBBTC ? { ...r, supplyBalanceRaw: cbbtcRaw } : { ...r, debtBalanceRaw: debtRaw },
    ),
  };
};

test("the live answer, a dust position past the line: Learn more says who can act, how much, the bonus, the pause read", async () => {
  const props = await pageProps(SPARK);
  assert.equal(props.view.status, "open", "the live read keeps the account open");
  const s = P.sparkPastText(props.chain);
  assert.match(s, /Anyone can now repay all of one debt asset in a call\./);
  assert.match(s, /The position gives up collateral worth the repayment plus 8%\./);
  assert.match(s, /None of this position's reserves is paused\./);
});

test("$50k of cbBTC at 0.97 (derived): up to half of one debt asset", async () => {
  const props = await pageProps(derivedAt(0.97));
  assert.ok(Math.abs(props.chain.healthFactor - 0.97) < 0.001);
  const s = P.sparkPastText(props.chain);
  assert.match(s, /Anyone can now repay up to half of one debt asset in a call\./);
  assert.match(s, /plus 8%\./);
  assert.doesNotMatch(s, /all of one debt asset/);
});

test("$50k of cbBTC at 1.37 (derived): the loan-to-value against the Max LTV", async () => {
  const html = notice(await pageProps(derivedAt(1.37)));
  // 0.82 liquidation threshold / 1.37
  assert.equal(
    text(html),
    "Borrowing stands at 59.9% of the collateral's value; SparkLend lets the account borrow up to 81.0%.",
  );
  assert.doesNotMatch(html, /data-spark-past-line/);
});

test("every supply seized and debt left (derived): no liquidator's terms, and what the debt still does", async () => {
  const html = notice(
    await pageProps({
      ...SPARK,
      healthFactor: 0,
      totalCollateralUsd: 0,
      availableBorrowsUsd: 0,
      avgLiquidationThreshold: 0,
      ltv: 0,
      reserves: SPARK.reserves.map((r) => (r.address === CBBTC ? { ...r, supplyBalanceRaw: "0" } : r)),
    }),
  );
  assert.equal(text(html), "No collateral is left to take, and interest still adds to the debt.");
  assert.doesNotMatch(html, /data-spark-past-line/);
});

test("in E-mode the sentence is the same, the category in the tip", async () => {
  const at = (label) => ({ ...derivedAt(1.37), ltv: 0.9, emode: { id: 1, label, ltv: 0.9, lt: 0.93 } });
  // The category stands in the Max LTV's tip, opened on a press (ui-jobs 1199).
  assert.match(text(notice(await pageProps(at("BTC")))), /SparkLend lets the account borrow up to 90\.0%\.$/);
  assert.match(notice(await pageProps(at("BTC"))), /90\.0%, the account&#x27;s Max LTV/);
  assert.match(text(notice(await pageProps(at(null)))), /SparkLend lets the account borrow up to 90\.0%\.$/);
});

test("past the line the page keeps who can act for Learn more, and shows a pause (ui-jobs 1286)", async () => {
  const { chain, view } = await pageProps(derivedAt(0.97));
  const LTV = "Borrowing stands at 84.5% of the collateral's value; SparkLend lets the account borrow up to 81.0%.";
  assert.equal(text(notice({ chain, view })), LTV);
  const paused = { ...chain, reserves: chain.reserves.map((r) => (r.symbol === "USDC" ? { ...r, paused: true } : r)) };
  const html = notice({ chain: paused, view });
  assert.match(html, /data-spark-past-line=""/);
  assert.equal(text(html), `The USDC reserve is paused, which stops any liquidation that uses it.${LTV}`);
});

test("an account that owes nothing says it cannot be liquidated, and no loan-to-value", async () => {
  const { chain, view } = await pageProps(derivedAt(1.37));
  const none = { ...view, borrows: [], healthFactor: null };
  assert.equal(
    text(notice({ chain: { ...chain, totalDebtUsd: 0, healthFactor: null }, view: none })),
    "This account owes nothing, so it cannot be liquidated.",
  );
  // Out or failed, the read has not shown the account to be free of debt.
  assert.equal(notice({ chain: null, view: { ...none, hfRead: "reading" } }), "");
  assert.doesNotMatch(text(notice({ chain: null, view: { ...none, hfRead: "unread" } })), /cannot be liquidated/);
});

test("a Max LTV of 0 says nothing more can be borrowed", async () => {
  const s = text(notice(await pageProps({ ...derivedAt(1.37), ltv: 0, availableBorrowsUsd: 0 })));
  assert.match(
    s,
    /Borrowing stands at \d+(\.\d+)?% of the collateral's value, and nothing more can be borrowed against it\./,
  );
});

test("the Pool read is out, failed, or finds no debt where the index still has some", async () => {
  const { chain, view } = await pageProps(derivedAt(1.37));
  assert.equal(notice({ chain: null, view: { ...view, hfRead: "reading" } }), "");
  assert.match(text(notice({ chain: null, view: { ...view, hfRead: "unread" } })), /was not read from the Pool/);
  // The overview says it, under the balances (`liveDiffers`).
  assert.equal(
    notice({ chain: { ...chain, totalDebtUsd: 0, healthFactor: null }, view: { ...view, healthFactor: null } }),
    "",
  );
});

test("a closed account states nothing here", async () => {
  const { view } = await pageProps(SPARK);
  assert.equal(notice({ chain: null, view: { ...view, status: "closed" } }), "");
});

test("a closed account says its balances left as spToken transfers, and only then", () => {
  const MOVED = "Its last supplied balance moved to another account as an spToken transfer.";
  const NO_POOL = "Its balances arrived and left as spToken transfers, with no Pool transaction.";
  let t = 0;
  const row = (eventType, over = {}, txHash = `0x${++t}`) => ({
    id: `${txHash}-${eventType}`,
    txHash,
    timestamp: t,
    context: { protocol: "spark", data: { eventType, reserveSymbol: "WETH", ...over } },
  });
  const supply = row("supply");
  const sent = row("transfer_out", { counterparty: "0x0000000000000000000000000000000000000009" });
  const ended = (events, folders = null, whole = true) => P.sparkEndedByTransfer(events, folders, whole);
  assert.equal(ended([supply, sent]), MOVED);
  assert.equal(ended([row("transfer_in"), row("transfer_out")]), NO_POOL);
  // The page holds part of the history: it cannot say no Pool transaction stands in it.
  assert.equal(ended([row("transfer_in"), row("transfer_out")], null, false), MOVED);
  assert.equal(ended([sent, row("withdraw")]), null);
  assert.equal(ended([supply, row("liquidation")]), null);
  assert.equal(ended([]), null);
  // The owner's withdrawal as ETH.
  assert.equal(ended([supply, row("transfer_out", { counterparty: P.SPARK_WETH_GATEWAY })]), null);
  // A liquidation's fee, the last row of its transaction.
  const liq = row("liquidation", { collateralSymbol: "WETH" });
  assert.equal(ended([supply, liq, row("transfer_out", { counterparty: P.SPARK_TREASURY }, liq.txHash)]), null);
  // The newest activity sits in a folder.
  const folder = (kind, verbs) => [{ kind, lastAt: 1e6, legs: verbs.map((verb) => ({ verb })) }];
  assert.equal(ended([supply], folder("transfer", [P.SPARK_WORDS.verb_sent])), MOVED);
  assert.equal(ended([supply], folder("transfer", [P.SPARK_WORDS.verb_sent, "Received"])), null);
  assert.equal(ended([supply], folder("liquidation", ["Seized"])), null);
});
