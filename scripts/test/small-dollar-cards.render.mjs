// Run by scripts/test/small-dollar-cards.test.mjs through tsx.
import { readFileSync } from "node:fs";
import { A, h, markup } from "./market-loaders.mjs";

const { AaveV3PositionCard } = await import("@/components/protocol/aave-v3/aave-v3-position-card");
const { CompoundV2PositionCard } = await import("@/components/protocol/compound-v2/compound-v2-position-card");
const { CompoundPositionCard } = await import("@/components/protocol/compound/compound-position-card");
const { LiquityV1PositionCard } = await import("@/components/protocol/liquity-v1/liquity-v1-position-card");
const { LiquityPositionCard } = await import("@/components/protocol/liquity-family/liquity-position-card");
const { compoundPositionsToMarkdown } = await import("@/lib/compound/position-to-markdown");
const { useMakerSheet } = await import("@/components/protocol/makerdao/makerdao-sheet");
const { MakerVaultHistoryProvider, useMakerVaultHistory } = await import("@/lib/makerdao/vault-history");
const { heldUsd, printedUsd } = await import("@/lib/shared/shown-usd");
const { aaveV3UsdReceipt, aaveV3UsdOf, aaveV3PrintedUsd } = await import("@/lib/aave-v3/usd-receipt");
const { compoundV2UsdReceipt } = await import("@/lib/compound-v2/usd-receipt");
const { compoundSideUsd } = await import("@/lib/compound/comet-usd");
const { collateralUsdProv } = await import("@/lib/liquity-v1/position-provenance");
const { liquityTroveFaceProv } = await import("@/lib/liquity/trove-card-provenance");
const { forkLiveVocab } = await import("@/lib/shared/liquity-fork-live-provenance");

const text = (node) =>
  markup(node)
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&lt;", "<")
    .replace(/\s+/g, " ");
const dollars = (node) => [...text(node).matchAll(/(?:[<−] )?\$[\d,.]+\d/g)].map((m) => m[0]);

const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const counts = { liquidationCount: 0, redemptionCount: 0, txCount: 1, lastActivityAt: 1_790_000_000 };
const cards = (amount) => {
  const usdc = { symbol: "USDC", address: USDC, decimals: 6, amount, amountRaw: String(Math.round(amount * 1e6)) };
  const comet = {
    ...counts,
    market: "usdc",
    marketLabel: "cUSDCv3",
    comet: A(3),
    account: A(5),
    status: "open",
    base: usdc,
    side: "lend",
    current: null,
    collateral: [],
    peak: { base: null, collateral: [] },
    everLiquidated: false,
    priceByAddress: { [USDC]: 1 },
  };
  return {
    aaveV3: dollars(
      h(AaveV3PositionCard, {
        v: {
          ...counts,
          wallet: A(5),
          market: "core",
          status: "open",
          supplies: [usdc],
          borrows: [],
          peakSupplies: [],
          peakBorrows: [],
          priceByAddress: { [USDC]: 1 },
        },
        surface: "detail",
      }),
    ),
    compoundV2: dollars(
      h(CompoundV2PositionCard, {
        v: {
          ...counts,
          wallet: A(5),
          status: "open",
          everLiquidated: false,
          supplies: [{ market: "usdc", symbol: "USDC", cSymbol: "cUSDC", principal: amount, current: amount }],
          borrows: [],
          peakSupplies: [],
          peakBorrows: [],
          priceByMarket: { usdc: 1 },
        },
        surface: "detail",
      }),
    ),
    compoundV3: dollars(h(CompoundPositionCard, { v: comet, surface: "detail" })),
    compoundV3Copy: compoundPositionsToMarkdown({
      wallet: A(5),
      views: [comet],
      chainByMarket: {},
      events: [],
      generatedAt: new Date(0),
    }).match(/\((?:< )?\$[^)]*\)/g),
    liquityV1: dollars(
      h(LiquityV1PositionCard, {
        v: {
          ...counts,
          wallet: A(5),
          epoch: 1,
          status: "open",
          collateral: amount,
          debt: 0,
          peakCollateral: 1,
          peakDebt: 1,
        },
        surface: "detail",
        live: true,
        priceUsd: 1,
        exports: null,
      }),
    ),
    liquityV2: dollars(
      h(LiquityPositionCard, {
        protocol: "liquity-v2",
        v: {
          ...counts,
          id: "7",
          status: "open",
          isZombie: false,
          collateralType: "WETH",
          collateral: amount,
          debt: 0,
          peakCollateral: 1,
          peakDebt: 1,
          interestRate: 4,
          isBatched: false,
          priceUsd: 1,
        },
        surface: "detail",
        exports: null,
      }),
    ),
  };
};

// What each card's receipt says of its rounding: the last row's note, or the
// Liquity receipts' closing words.
const receipts = (amount) => {
  const last = (r) => [r.prov.inputs.at(-1).value, r.prov.inputs.at(-1).note ?? null];
  const said = (p) => p.summary.match(/to the cent[^.]*(?:\.01)?/)[0];
  const rows = { reserves: [{ symbol: "USDC", address: USDC, amount }], prices: { [USDC]: 1 }, face: "cents" };
  return {
    aaveV3: last(aaveV3UsdReceipt({ what: "x", rows, oracle: { name: "o" }, amountNote: () => "", via: "v" })),
    compoundV2: last(
      compoundV2UsdReceipt({
        what: "x",
        lines: [{ market: "usdc", symbol: "USDC", cSymbol: "cUSDC", amount, amountNote: "" }],
        prices: { usdc: 1 },
        face: "cents",
        via: "v",
      }),
    ),
    compoundV3: last(
      compoundSideUsd({
        what: "x",
        side: "supply",
        view: { marketLabel: "cUSDCv3", comet: A(3), priceByAddress: { [USDC]: 1 } },
        legs: [{ symbol: "USDC", address: USDC, amount }],
        balance: { source: "replay" },
      }),
    ),
    liquityV1: said(collateralUsdProv(amount, 1)),
    liquityV2: said(
      liquityTroveFaceProv({ v: { collateralType: "WETH" }, live: null, coll: amount, debt: 0, rate: 4, priceUsd: 1 })
        .collUsd,
    ),
    fork: said(forkLiveVocab("ebisu").forkUsdProv("Collateral", "weETH", { amount, price: 1 })),
    figure: [aaveV3UsdOf(rows), aaveV3PrintedUsd(rows)],
  };
};

// The sample vault's transfer, its debt cut to put its liquidation price under a cent.
const { timeline } = JSON.parse(
  readFileSync(new URL("../fixtures/makerdao-position-page/sample.json", import.meta.url), "utf8"),
);
const give = (timeline.events ?? timeline).find((e) => e.actionType === "give");
const block = give.blockNumber;
const ilkAt = new Map([[block, { block, priceUsd: 2000, priceExact: "2000", mat: 1.5, dustDai: 0 }]]);
const liquidatesAt = (over) => {
  let out;
  const ctx = { ...give.context.data, ...over };
  const Read = () => {
    const s = useMakerSheet(ctx, { txHash: give.txHash, blockNumber: block, urn: ctx.urn, ilk: ctx.ilk });
    const row = s.panels.flatMap((p) => p.rows).find((x) => x.key === "liquidates-at");
    out = [row.value.text ?? row.value.none, row.change?.text ?? null];
    return null;
  };
  const Held = ({ children }) =>
    h(MakerVaultHistoryProvider, { value: { ...useMakerVaultHistory(), ilkAt } }, children);
  markup(h(Held, null, h(Read)));
  return out;
};
process.stdout.write(
  `${JSON.stringify({
    figure: { held: heldUsd(0.007, 1), printed: printedUsd(heldUsd(0.007, 1), 0.007), zero: printedUsd(0, 0) },
    half: cards(0.007),
    under: cards(0.003),
    cent: cards(0.01),
    receipts: { half: receipts(0.007), under: receipts(0.003), cent: receipts(0.01) },
    maker: {
      sample: liquidatesAt({}),
      under: liquidatesAt({ debtAfter: "0.4" }),
      moved: liquidatesAt({ debtAfter: "0.4", debtChange: "0.2", eventType: "frob" }),
    },
  })}\n`,
  () => process.exit(0),
);
