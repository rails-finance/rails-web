// The SparkLend card's explanation, drawn through the card's slot with every
// prop the position page passes (rails-ops ui-jobs 920). A capture of
// 0x79af…17aa reported the pane empty; the pane stays mounted in a "hidden"
// wrapper while closed, and the capture never opened it. These tests open the
// slot (SectionExplainer, defaultOpen) over SparkPositionExplanation with the
// props app/(app)/ethereum/spark/[wallet]/position-view.tsx derives: the
// route's answer named by nameSparkAnswer, the listing view through
// viewFromSummary and sparkViewWithLiveRead, the card captions from
// computeSparkCardCaptions, the activity counts and the external-actor
// summary. Run: npm test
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
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/spark-explainer-full-"));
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
        'export { SparkPositionExplanation } from "@/components/protocol/spark/spark-position-explanation";',
        'export { viewFromSummary } from "@/components/protocol/spark/spark-position-card";',
        'export { SectionExplainer } from "@/components/shared/section-explainer";',
        'export { computeSparkCardCaptions } from "@/lib/spark/economics";',
        'export { nameSparkAnswer } from "@/lib/sources/api/aave-v3-position-head";',
        'export { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";',
        'export { withFolderActors } from "@/lib/shared/timeline-folder-reductions";',
        'export { hfLabelV4 } from "@/lib/aave-v4/format";',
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
/** The page's rows, as the page hands them to summariseExternalActors: a
 *  Summer.fi DPM proxy, opened by its owner's transaction and run after by
 *  another account. */
const OWNER_TX = "0x00000000000000000000000000000000000000aa";
const OPERATOR = "0x00000000000000000000000000000000000000bb";
const rowsOf = (wallet) => [
  { txFrom: OWNER_TX, poolCaller: wallet, wallet },
  ...Array.from({ length: 5 }, () => ({ txFrom: OPERATOR, poolCaller: OPERATOR, wallet })),
];

/** Everything position-view.tsx passes to SparkPositionExplanation for an open
 *  account whose whole history is on the page (no folders, no opening). */
async function pageProps(raw, summaryOver = {}) {
  const { _capture, ...answer } = raw;
  const chain = await P.nameSparkAnswer(answer);
  const liveView = P.sparkViewWithLiveRead(P.viewFromSummary(summaryOf(answer, summaryOver)), chain);
  const captions = P.computeSparkCardCaptions(liveView, [], chain, undefined, [], null);
  const externalActivity = P.withFolderActors(
    P.withOpeningActors(P.summariseExternalActors(rowsOf(chain.wallet)), undefined, 0),
    null,
  );
  // The page counts its rows by act; six rows: two supplies, a withdrawal,
  // two borrows and a repayment.
  const activity = { supply: 2, withdraw: 1, borrow: 2, repay: 1 };
  return { chain, captions, view: liveView, externalActivity, activity };
}

/** The card's slot, opened: SectionExplainer → ProvenanceInfoTabs (keepMounted). */
const slotHtml = (props, defaultOpen = true) =>
  renderToStaticMarkup(
    h(P.SectionExplainer, {
      slot: { body: h(P.SparkPositionExplanation, props), defaultOpen },
      label: "position explanation",
    }),
  );
/** The open pane's markup sits in no "hidden" wrapper. */
const assertOpen = (html) => {
  assert.doesNotMatch(html, /class="hidden"/, "the open pane sits in a hidden wrapper");
  assert.match(html, /data-explain-group=/, "the slot drew the pane's groups");
};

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

// ── The live answer: a dust position past the line ───────────────────────────

test("920 spark (live 0x79af…17aa, full page props): the opened slot draws the lead, the three Risk sentences and four groups", async () => {
  const props = await pageProps(SPARK);
  assert.equal(props.view.status, "open", "the live read keeps the account open");
  assert.ok(props.captions.borrowRate, "the captions carry the borrow rate");
  const hf = P.hfLabelV4(SPARK.healthFactor);
  assert.equal(hf, "0.7469");
  const html = slotHtml(props);
  assertOpen(html);
  const s = text(html);
  assert.match(s, new RegExp(`The account borrows against its supplied collateral, held at a ${hf} health factor\\.`));
  assert.match(s, /Anyone can now repay all of one debt asset in a call\./);
  assert.match(s, /The position gives up collateral worth the repayment plus 8%\./);
  assert.match(s, /None of this position's reserves is paused\./);
  for (const g of ["Holdings", "Risk", "Rate", "History"]) {
    assert.match(html, new RegExp(`data-explain-group="${g}"`), `the ${g} group`);
  }
  // externalActivity draws the operator bullet; activity draws the counts line
  // only on a record of 50 transactions or more, so not on these six.
  assert.match(s, /Of the 6 events on this account's timeline, 5 were executed by an address other than the owner's\./);
  assert.doesNotMatch(s, /Most of its \d+ transactions/);
  // The listing row's count raised to 80 (derived): the counts line draws,
  // from the same activity (three of six acts borrow or repay).
  const long = text(slotHtml(await pageProps(SPARK, { txCount: 80 })));
  assert.match(long, /Most of its 80 transactions were repeated borrowing and repaying\./);
  assert.match(long, /5 were executed by an address other than the owner's\./);
});

test("920 spark (live 0x79af…17aa): closed, the slot keeps the same pane mounted in a hidden wrapper", async () => {
  const html = slotHtml(await pageProps(SPARK), false);
  assert.match(html, /class="hidden"/);
  assert.match(text(html), /held at a 0\.7469 health factor\./);
});

// ── Derived from the live answer: about $50k of cbBTC collateral ────────────

test("920 spark (derived from 0x79af…17aa, $50k cbBTC at 0.97): up to half of one debt asset, the bonus, the pause read", async () => {
  const props = await pageProps(derivedAt(0.97));
  assert.ok(props.chain.totalCollateralUsd > 49_000 && props.chain.totalCollateralUsd < 51_000);
  const html = slotHtml(props);
  assertOpen(html);
  const s = text(html);
  assert.match(s, new RegExp(`held at a ${P.hfLabelV4(props.chain.healthFactor)} health factor\\.`));
  assert.ok(Math.abs(props.chain.healthFactor - 0.97) < 0.001);
  assert.match(s, /Anyone can now repay up to half of one debt asset in a call\./);
  assert.match(s, /The position gives up collateral worth the repayment plus 8%\./);
  assert.match(s, /None of this position's reserves is paused\./);
  assert.doesNotMatch(s, /all of one debt asset/);
});

test("920 spark (derived from 0x79af…17aa, $50k cbBTC at 1.37): the LTV and the room to fall, and no next-step line", async () => {
  const props = await pageProps(derivedAt(1.37));
  const html = slotHtml(props);
  assertOpen(html);
  const s = text(html);
  assert.match(s, new RegExp(`held at a ${P.hfLabelV4(props.chain.healthFactor)} health factor\\.`));
  assert.ok(Math.abs(props.chain.healthFactor - 1.37) < 0.001);
  assert.match(s, /Borrowing stands at \d+(\.\d+)?% of the collateral's value, against a 81\.0% Max LTV\./);
  assert.match(s, /A fall of about 27% in cbBTC, to \$[\d.]+K, would make the account liquidatable\./);
  assert.doesNotMatch(s, /Anyone can now|gives up collateral worth|reserves is paused|reserve is paused/);
});
