// The CoW trade card's Position cell (ui-jobs 1020): on a trade that served an Aave
// position swap (`trade.aave`), the Figures draw a Position cell before Settlement,
// the position's short wallet linked to the swap's event over its market; a trade
// without `aave` draws none. The card is rendered by React's server renderer from
// fixtures, its shell stubbed to draw the Figures grid (EventCellGrid) the opened
// card draws; bundled with esbuild as moonwell-run-price.test.mjs does. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/cow-trade-position-"));
let React, renderToStaticMarkup, CowTradeCard;
try {
  const out = join(dir, "card.mjs");
  await esbuild.build({
    entryPoints: [join(ROOT, "components/protocol/cow/cow-trade-card.tsx")],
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
        // The shell opens Figures only on a click; this stub draws the cells grid in its place.
        name: "figures-open",
        setup: (b) => {
          b.onResolve({ filter: /^@\/components\/shared\/event-card$/ }, (a) =>
            a.importer.endsWith("cow-trade-card.tsx") ? { path: "event-card", namespace: "stub" } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: `import { EventCellGrid } from ${JSON.stringify(join(ROOT, "components/shared/event-cells.tsx"))};
export function EventCard({ slots }) {
  return <div data-stub-figures="">{"none" in slots.cells || "pending" in slots.cells ? null : <EventCellGrid cells={slots.cells} />}</div>;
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
  React = await import("react");
  ({ renderToStaticMarkup } = await import("react-dom/server"));
  ({ CowTradeCard } = await import(pathToFileURL(out).href));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const WALLET = "0xa3956ea154715c1934f36374c24c44ab187e7c05";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const TX = `0x${"ab".repeat(32)}`;
const SWAP_KEY = `${TX}:7`;

const trade = (aave) => ({
  id: `${TX}:3`,
  blockNumber: 21_000_000,
  timestamp: 1_730_000_000,
  txHash: TX,
  logIndex: 3,
  txFrom: "0x1111111111111111111111111111111111111111",
  owner: "0x2222222222222222222222222222222222222222",
  sellToken: WETH,
  buyToken: USDC,
  sellAmount: "1000000000000000000",
  buyAmount: "2500000000",
  feeAmount: "0",
  orderUid: "0x01",
  validTo: null,
  settlementTrades: 1,
  aave,
});

const sell = { address: WETH, symbol: "WETH", decimals: 18 };
const buy = { address: USDC, symbol: "USDC", decimals: 6 };
const render = (aave) =>
  renderToStaticMarkup(React.createElement(CowTradeCard, { trade: trade(aave), sell, buy, isLast: true }));

/** The labels of the drawn cells, in order. */
const labels = (html) => [...html.matchAll(/>(Sold|Bought|Executed price|Fee|Position|Settlement)</g)].map((m) => m[1]);

test("a trade that served an Aave V3 swap draws a Position cell linked to the swap's event", () => {
  const html = render({
    family: "aave-v3",
    market: "core",
    wallet: WALLET,
    swapKey: SWAP_KEY,
    kind: "repay_with_collateral",
  });
  assert.match(html, /data-cow-trade-position="aave-v3"/);
  const href = `/ethereum/aave-v3/${WALLET}/event/${encodeURIComponent(SWAP_KEY)}?market=core`;
  const cell = html.slice(html.indexOf('data-cow-trade-position="aave-v3"'));
  assert.ok(cell.includes(`href="${href}"`), "the wallet links to the swap's event");
  assert.match(cell, /0xa395…7c05/);
  assert.match(cell, />core</);
  // Position comes before Settlement.
  const order = labels(html);
  assert.ok(order.indexOf("Position") >= 0 && order.indexOf("Position") < order.indexOf("Settlement"), order.join());
});

test("an Aave V4 swap links to the spoke's position event", () => {
  const html = render({ family: "aave-v4", market: "main", wallet: WALLET, swapKey: SWAP_KEY, kind: "debt_swap" });
  assert.match(html, /data-cow-trade-position="aave-v4"/);
  assert.ok(html.includes(`href="/ethereum/aave-v4/spoke/main/${WALLET}/event/${encodeURIComponent(SWAP_KEY)}"`));
});

test("a trade without an Aave swap draws no Position cell", () => {
  for (const aave of [null, undefined]) {
    const html = render(aave);
    assert.doesNotMatch(html, /data-cow-trade-position/);
    assert.doesNotMatch(html, />Position</);
    assert.match(html, />Settlement</);
  }
});
