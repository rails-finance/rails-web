// Moonwell's run cards state no effective price (ui-jobs 1016): the collateral
// is seized as mTokens, and a folder mixing repays with a liquidation takes the
// larger of the two sums as its Repaid.
// The cards are rendered by React's server renderer from fixtures, with the
// Explanation drawn open; the spec is bundled with esbuild as
// wallet-ens-stream.test.mjs does. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/moonwell-run-price-"));
let mod;
try {
  const out = join(dir, "runs.mjs");
  await esbuild.build({
    stdin: {
      contents:
        'export { MOONWELL_ACTIVITY_RUNS, MOONWELL_FOLDER_REGISTER } from "@/lib/moonwell/timeline-runs"; export { RUN_PRICE_WORDS } from "@/lib/shared/run-price";',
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
    loader: { ".yaml": "text" },
    plugins: [
      {
        // The card's shell opens its Explanation only on a click; this stub
        // draws the Explanation's bullets in its place, so the markup holds the
        // run card's own sentences.
        name: "explanation-open",
        setup: (b) => {
          b.onResolve({ filter: /^@\/components\/shared\/event-card$/ }, (a) =>
            a.importer.endsWith("timeline-run-card.tsx") ? { path: "event-card", namespace: "stub" } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: `export { groupCardKey } from ${JSON.stringify(join(ROOT, "components/shared/event-card.tsx"))};
export function EventCard({ slots }) {
  return <div data-stub-explanation="">{slots.explainer.first}{slots.explainer.body}</div>;
}`,
            loader: "tsx",
            resolveDir: ROOT,
          }));
        },
      },
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  mod = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const { renderToStaticMarkup } = await import("react-dom/server");

const WALLET = "0x1111111111111111111111111111111111111111";
const KEEPER = "0x2222222222222222222222222222222222222222";

let n = 0;
/** A keeper-signed Moonwell row on the wallet's timeline. */
function row(eventType, data, tx = `0x${(++n).toString(16).padStart(64, "0")}`) {
  return {
    id: `${tx}:${n}`,
    txHash: tx,
    blockNumber: 1000 + n,
    timestamp: 1_700_000_000 + n * 60,
    wallet: WALLET,
    actionType: eventType,
    actionLabel: eventType,
    context: {
      protocol: "moonwell",
      data: { eventType, market: "0xmarket", side: "debt", txFrom: KEEPER, ...data },
    },
  };
}

/** One liquidation: the debt it repaid in USDC, the mWETH it seized. */
const liquidation = (repaid, seized, tx) =>
  row(
    "liquidation",
    { marketSymbol: "USDC", assetsDelta: String(repaid), collateralSymbol: "WETH", seizeTokens: String(seized) },
    tx,
  );
const repay = (amount, tx) => row("repay", { marketSymbol: "USDC", assetsDelta: String(amount) }, tx);

/** The run card's Explanation as text. */
function card(events) {
  const [spec] = mod.MOONWELL_ACTIVITY_RUNS;
  assert.ok(events.every(spec.match), "every fixture row joins the run");
  const html = renderToStaticMarkup(spec.render(events, { isLast: true, children: null }));
  return html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
}

test("a run of liquidations alone states no price", () => {
  const text = card([liquidation(3000, 50), liquidation(3000, 50)]);
  assert.match(text, /repaid 6K USDC and seized 100 mWETH\./, "the card is drawn");
  assert.ok(!text.includes(mod.RUN_PRICE_WORDS.price), text);
});

test("a run mixing repays with a liquidation states no price", () => {
  // The repays outweigh the liquidation's own debt leg, so the card's Repaid
  // reads the repays: a price over it would divide them by the seized mWETH.
  const text = card([repay(9000), liquidation(3000, 50), repay(1000)]);
  assert.match(text, /repaid 10K USDC and seized 50 mWETH\./, "the card is drawn");
  assert.ok(!text.includes(mod.RUN_PRICE_WORDS.price), text);
});

test("a served folder of liquidations, alone or mixed with repays, states no price", () => {
  const mixed = mod.MOONWELL_FOLDER_REGISTER({
    kind: "activity",
    other: 0,
    counts: [
      { key: "liquidation", count: 1 },
      { key: "repay", count: 2 },
    ],
  });
  assert.equal(mixed.effectivePrice, false);
  const solo = mod.MOONWELL_FOLDER_REGISTER({ kind: "activity", other: 0, counts: [{ key: "liquidation", count: 2 }] });
  assert.equal(solo.effectivePrice, false);
});

test("a folder holding liquidations counts them, and opens to every row", () => {
  // One liquidation is its own row and the repayment row beside it.
  const html = (events) => {
    const [spec] = mod.MOONWELL_ACTIVITY_RUNS;
    return renderToStaticMarkup(spec.render(events, { isLast: true, children: null }));
  };
  const two = html([
    repay(3000, "0xa"),
    liquidation(3000, 50, "0xa"),
    repay(1000, "0xb"),
    liquidation(1000, 20, "0xb"),
  ]);
  assert.match(two, /2 liquidations/);
  assert.match(two, /4 (grouped )?events/);
  assert.ok(!/4 liquidations/.test(two));
  assert.match(html([repay(3000, "0xa"), repay(1000, "0xb")]), /2 repayments/);

  const mixed = mod.MOONWELL_FOLDER_REGISTER({
    kind: "activity",
    other: 0,
    counts: [
      { key: "liquidation", count: 6 },
      { key: "repay", count: 6 },
    ],
  });
  assert.equal(mixed.countKey, "liquidation");
  assert.equal(mixed.memberNoun, "liquidation");
  assert.deepEqual(
    ["Repaid", "Seized", "Sent", "Received"].map((verb) => mixed.legOverRows({ verb })),
    [true, false, true, true],
  );
  assert.match(mixed.legNote({ verb: "Sent" }), /seizure transfers count under Seized/);
  assert.equal(mixed.legNote({ verb: "Received" }), undefined);
});
