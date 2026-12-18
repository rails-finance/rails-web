// The closed Liquity V1 life's Explanation (components/protocol/liquity-v1/liquity-v1-position-explanation.tsx,
// `LiquityV1ClosedEpochExplanation`), rendered to markup: a life closed by a full redemption states the ETH taken
// from the Trove and the redemptions' net as the Lifetime flows outcome does (liquityV1RedemptionOutcomeProvs), and
// says the ETH taken is on the block price where the page holds no CollSurplusPool read. The component is bundled
// with tsx's esbuild into a temporary module under node_modules/.cache, as cow-trade-notes.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { yamlContent } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { liquityV1RedemptionTotals, liquityV1RedemptionOutcomeProvs, ON_BLOCK_PRICE } = await import(
  "../../lib/liquity-v1/economics.ts"
);
const { fmtUsdSigned } = await import("../../lib/liquity-v1/event-figures.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/v1-closed-pane-"));
const out = join(dir, "pane.mjs");
let React, renderToStaticMarkup, LiquityV1ClosedEpochExplanation;
try {
  await esbuild.build({
    entryPoints: [join(ROOT, "components/protocol/liquity-v1/liquity-v1-position-explanation.tsx")],
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      yamlContent,
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  React = await import("react");
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ LiquityV1ClosedEpochExplanation } = await import(pathToFileURL(out).href));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const WALLET = "0x017eff261795b59a61590d6a419ff13d466883aa";
const REDEEM_TX = "0x" + "4b".repeat(32);
/** receipt-families.dom.tsx's TX(75): the pool's credit at an in-transaction $2,499.50, the row's price $2,500. */
const CREDIT_RAW = "1234469116045875842";
const REDEEM = {
  id: "liquity-v1-2",
  txHash: REDEEM_TX,
  blockNumber: 20_000_002,
  timestamp: 1_700_007_200,
  wallet: WALLET,
  actionLabel: "Redemption",
  context: {
    protocol: "liquity-v1",
    data: {
      epoch: 1,
      eventType: "redemption",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
      collBefore: "3.506172839506172839",
      collAfter: "0",
      collDelta: "-3.506172839506172839",
      debtBefore: "5878.123456789012345678",
      debtAfter: "0",
      debtDelta: "-5878.123456789012345678",
    },
  },
};
const VIEW = {
  status: "closed",
  lastActivityAt: 1_700_007_200,
  peakCollateral: 0,
  peakDebt: 0,
  txCount: 0,
  redemptionCount: 1,
};

/** The pane's markup, its tags dropped. */
const paneText = (redemptions) =>
  renderToStaticMarkup(
    React.createElement(LiquityV1ClosedEpochExplanation, {
      v: VIEW,
      lastAction: "redemption",
      redemptions,
      priceNow: 3000,
    }),
  )
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");

test("without the surplus read the pane's ETH taken says it is on the block price", () => {
  const t = liquityV1RedemptionTotals([REDEEM], 1, null);
  assert.equal(t.onBlockPrice, true);
  const text = paneText(t);
  assert.match(text, /A redemption took 2\.2712 ETH from the Trove\./);
  assert.ok(text.includes(ON_BLOCK_PRICE.trim()), text);
});

test("with the read the pane states the card's ETH taken, with no block-price sentence", () => {
  const t = liquityV1RedemptionTotals([REDEEM], 1, { tx: REDEEM_TX, raw: CREDIT_RAW });
  assert.equal(t.onBlockPrice, false);
  const text = paneText(t);
  // 2.271703723460296997 at four places.
  assert.match(text, /A redemption took 2\.2717 ETH from the Trove\./);
  assert.ok(!text.includes(ON_BLOCK_PRICE.trim()), text);
});

test("the pane's net figures are the Lifetime flows outcome's", () => {
  for (const surplus of [null, { tx: REDEEM_TX, raw: CREDIT_RAW }]) {
    const t = liquityV1RedemptionTotals([REDEEM], 1, surplus);
    const { netThen, netNow } = liquityV1RedemptionOutcomeProvs(t, 3000);
    const text = paneText(t);
    const then = fmtUsdSigned(Math.abs(netThen) < 0.005 ? 0 : netThen);
    assert.ok(text.includes(`netted the owner ${then} at its price, and ${fmtUsdSigned(netNow)}`), text);
  }
});
