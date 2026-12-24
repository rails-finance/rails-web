// The market pages that read in the browser, and Maple's and Lido Lend's, each
// drawn from made-up answers: the figure a receipt states is the page's to the
// digits the page shows, a read's is in full, and one worked out carries the
// note that its last digits are approximate.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { bundle, launch, openPage, REPO, shell } from "./dom-harness.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { LIDO_LEND_MARKETS } = await import("../../lib/lido-lend/deployment.ts");
const lido = await import("../../lib/lido-lend/fixtures.ts");
const { lidoLendMarketView, lidoLendSummary } = await import("../../lib/lido-lend/rows.ts");
const { lidoLendHead } = await import("../../lib/lido-lend/head.ts");

/** The loader's answer over the stub client of market-digits.render.mjs. */
const answerOf = (family) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/market-digits.render.mjs",
        family,
      ],
      { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    )
      .trim()
      .split("\n")
      .at(-1),
  )[family].answer;

const aave = answerOf("aave");
const maple = answerOf("maple");
const reserve = aave.reserves[0];
const wallet = (d) => `0x${String(d).repeat(40)}`;
const holders = {
  chainId: 1,
  source: "the positions view",
  refreshedAt: "2026-12-24T00:00:00Z",
  units: "in the token's smallest unit",
  leftOut: { suppliers: [], borrowers: [] },
};

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const V4 = {
  hubs: {
    blockNumber: 26_000_000,
    hubs: ["core"],
    lines: [
      ["main", "Main", "12345678901234567890123", "7654321098765432109876"],
      ["bluechip", "Bluechip", "2345678901234567890123", "1654321098765432109876"],
    ].map(([spoke, spokeName, addedAssets, totalOwed]) => ({
      hub: "core",
      spoke,
      spokeName,
      assetId: 1,
      symbol: "WETH",
      underlying: WETH,
      decimals: 18,
      lt: 0.8,
      addCap: "20000",
      drawCap: "10000",
      addedAssets,
      totalOwed,
      riskPremiumThreshold: 0,
      active: true,
      halted: false,
      canSupply: true,
      canBorrow: true,
      borrowRate: "34567890123456789012345678",
      liquidityFeeBps: 1000,
    })),
    positionCounts: { core: 2 },
    updatedAt: "2026-12-24T00:00:00Z",
  },
  oracle: { success: true, prices: { [WETH]: { usd: 2641.65186528 } }, blockNumber: 26_000_000 },
  head: {
    chainId: 1,
    blockNumber: 26_000_000,
    blockTime: 1_798_000_000,
    readAt: "2026-12-24T00:00:00Z",
    provider: "fixture",
    spoke: { address: wallet(1), oracle: wallet(2), liquidationConfig: null },
    reserve: {
      reserveId: 1,
      underlying: WETH,
      hub: wallet(3),
      hubName: "Core",
      assetId: 1,
      decimals: 18,
      dynamicConfigKey: 0,
      config: { borrowable: "true", collateralRisk: "0" },
      dynamicConfig: { collateralFactor: "8000", maxLiquidationBonus: "10500", liquidationFee: "1000" },
      price: "264165186528",
      priceDecimals: "8",
      priceSource: null,
    },
    hub: {
      added: "14691357802469135780246",
      owedDrawn: "9308642197530864219752",
      owedPremium: "0",
      totalOwed: "9308642197530864219752",
      liquidity: "5382715604938271560494",
      drawnRateRay: "34567890123456789012345678",
      config: { liquidityFee: "1000" },
      interestRateData: null,
    },
    spokeLine: {
      added: "12345678901234567890123",
      totalOwed: "7654321098765432109876",
      config: { addCap: "20000", drawCap: "10000", active: "true", halted: "false" },
    },
  },
};

const market = LIDO_LEND_MARKETS[0];
const rows = lido.fixturePositions({ limit: 200 }).rows;
const lidoLend = {
  view: lidoLendMarketView(market, lido.fixtureMarketState(), lido.fixtureMarketControls()),
  vault: lidoLendSummary(rows.filter((r) => r.owner.toLowerCase() === market.vault.address)),
  depositors: null,
  head: lidoLendHead(lido.fixtureHeadRaw(null), market, undefined, true),
  fixtures: true,
};

/** The page's reads by path, whatever their query. */
const READS = {
  "/api/chain/aave-v3/market": aave,
  "/api/aave-family/reserve-holders": {
    ...holders,
    market: "aave-v3",
    reserve: reserve.address,
    suppliers: [{ rank: 1, wallet: wallet(4), amount: "4345678901234567890123", lastEventBlock: 1, positionPath: "/" }],
    borrowers: [{ rank: 1, wallet: wallet(5), amount: "1654321098765432109876", lastEventBlock: 1, positionPath: "/" }],
  },
  "/api/aave/reserve-deficit": {
    market: "aave-v3",
    chainId: 1,
    pool: aave.pool,
    asset: { address: reserve.address, symbol: reserve.symbol, decimals: 18 },
    source: "the write-offs table",
    wholeFrom: 1,
    units: "raw",
    totals: { count: 1, writtenOff: "5210987654321098767" },
    rows: [
      {
        user: wallet(6),
        writtenOff: { raw: "5210987654321098767", decimals: 18 },
        block: 25_000_000,
        timestamp: 1_790_000_000,
        txHash: `0x${"ab".repeat(32)}`,
        logIndex: 1,
        pool: aave.pool,
        liquidation: null,
      },
    ],
  },
  "/api/aave-v4/hubs": V4.hubs,
  "/api/oracle/aave-v4": V4.oracle,
  "/api/aave-v4/reserve/head": V4.head,
  "/api/aave-v4/reserve/holders": {
    ...holders,
    spoke: "main",
    asset: WETH,
    reserveId: 1,
    hub: "core",
    suppliers: [{ rank: 1, wallet: wallet(4), amount: "4345678901234567890123", readBlock: 26_000_000 }],
    borrowers: [{ rank: 1, wallet: wallet(5), amount: "1654321098765432109876", readBlock: 26_000_000 }],
  },
};

/** Per page: the data it is handed, the reads it states in full, the figures it
 *  works out and marks approximate, and how many receipts state a number. */
const PAGES = {
  "aave market": {
    exact: [
      "32,612,985.69759423716175821703862944",
      "20,220,051.60800576283823914130950528",
      "12,392,934.08958847432351907572912416",
    ],
    worked: ["2.12345678901235", "3.45678901234568"],
    least: 7,
  },
  "aave reserve": {
    data: reserve.address,
    exact: [
      "2,641.65186528",
      "32,612,985.69759423716175821703862944",
      "8,482.3115264283824046213543792",
      "3.210987654321098765",
      "5.210987654321098767",
      "2.000000000000000002",
      "4,345.678901234567890123",
      "1,654.321098765432109876",
    ],
    worked: ["2.12345678901235", "3.45678901234568", "61.7283945061805", "35.1999994168", "21.6129043636836"],
    least: 18,
  },
  "aave-v4 spoke": {
    exact: [
      "32,612,985.69759423716175821703862944",
      "20,220,051.60800576283823914130950528",
      "6,196,467.04479423716176085869049472",
    ],
    worked: ["1.99079852901524", "3.51723039464814", "76.5432109876543"],
    least: 7,
  },
  "aave-v4 reserve": {
    data: WETH,
    exact: [
      "2,641.65186528",
      "32,612,985.69759423716175821703862944",
      "38,809,452.74238847432351643407725888",
      "6,196,467.04479423716176085869049472",
      "4,345.678901234567890123",
      "1,654.321098765432109876",
    ],
    worked: ["1.99079852901524", "63.3613470088271", "35.1999994168", "21.6129043636836"],
    least: 12,
  },
  "aave-v4 hubs": {
    exact: [],
    worked: [
      "38,809,452.74",
      "24,590,192.02",
      "14,219,260.72",
      "63.3613470088271",
      "3.51723039464814",
      "1.99079852901524",
      "76.5432109876543",
    ],
    least: 12,
  },
  "maple pools": {
    data: maple,
    exact: [
      "1,000,000,000.000007",
      "900,000,000.000011",
      "1.111111",
      "1.099999",
      "200,000,000.000003",
      "300,000,000.000001",
      "500,000,000.000003",
      "12,345.678901",
      "23.456789",
    ],
    worked: [],
    least: 18,
  },
  "maple band": {
    data: maple,
    exact: ["1.099999", "200,000,000.000003", "800,000,000.000004", "23.456789"],
    worked: ["13,717.420679"],
    least: 9,
  },
  "lido-lend market": {
    data: lidoLend,
    exact: ["1,020.3", "560.51", "1.2234", "767.561"],
    worked: ["1.49432158891763", "3.04545339368482"],
    least: 6,
  },
};

const browser = await launch();
const js = browser ? await bundle("market-receipts.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

/** An answer as one kept from before the digits were sent. */
const bare = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === "exact" ? undefined : v)));

async function draw(page, data, reads = READS) {
  const { ctx, page: tab } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
  const errors = [];
  tab.on("pageerror", (e) => errors.push(e.message));
  await tab.route("**/api/**", (r) => {
    const body = reads[new URL(r.request().url()).pathname];
    return body ? r.fulfill({ json: body }) : r.fulfill({ status: 502, json: {} });
  });
  await tab.evaluate(([p, d]) => window.t.mount(p, d), [page, data]);
  await tab.waitForLoadState("networkidle", { timeout: 10_000 });
  const got = await tab.evaluate(() => window.t.receipts());
  await ctx.close();
  assert.deepEqual(errors, []);
  return got;
}

const SCALE = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
/** The one number a figure shows and half its last digit; null for words, a range or a date. */
function shownNumber(text) {
  const found = [...text.matchAll(/(\d[\d,]*)(\.\d+)?([KMBT](?![A-Za-z]))?/g)];
  if (found.length !== 1) return null;
  const [, whole, part = "", unit] = found[0];
  const scale = SCALE[unit] ?? 1;
  return {
    n: Number(whole.replaceAll(",", "") + part) * scale,
    half: (0.5 * scale) / 10 ** Math.max(0, part.length - 1),
  };
}
const number = (s) => Number(s.replaceAll(",", ""));

/** Each receipt's figure is the page's, to the digits the page shows; a token
 *  amount that echoes its dollar figure's receipt states what that one does. */
function matches(got) {
  let checked = 0;
  for (const { shown, states, echo } of got) {
    if (echo) {
      assert.ok(
        got.some((r) => !r.echo && r.states === states),
        `${shown} echoes no receipt`,
      );
      continue;
    }
    const s = shownNumber(shown);
    if (!s || !/^[\d,]+(\.\d+)?$/.test(states) || shown.includes("<")) continue;
    checked += 1;
    assert.ok(Math.abs(number(states) - s.n) <= s.half * (1 + 1e-9), `${shown} / ${states}`);
  }
  return checked;
}

const stating = (got, value) => got.filter((r) => r.states === value);

for (const [page, { data = null, exact, worked, least }] of Object.entries(PAGES))
  test(`${page}: every receipt's figure is the page's, and one worked out carries the note`, opts, async () => {
    const got = await draw(page, data);
    const checked = matches(got);
    assert.ok(checked >= least, `${checked} receipts state a number`);
    for (const [values, approximate] of [
      [exact, false],
      [worked, true],
    ])
      for (const value of values) {
        const found = stating(got, value);
        assert.ok(found.length > 0, `${value} is on no receipt`);
        assert.ok(
          found.every((r) => r.approximate === approximate),
          `${value} ${approximate ? "lacks" : "carries"} the note`,
        );
      }
  });

test("aave reserve: an answer without its digits states the same figures, approximate", opts, async () => {
  const got = await draw("aave reserve", reserve.address, {
    ...READS,
    "/api/chain/aave-v3/market": bare(aave),
  });
  assert.ok(matches(got) >= PAGES["aave reserve"].least);
  for (const shown of ["$2,642", "$32.6M", "$8.5K"]) {
    const found = got.filter((r) => r.shown === shown);
    assert.ok(found.length > 0 && found.every((r) => r.approximate), shown);
  }
});
