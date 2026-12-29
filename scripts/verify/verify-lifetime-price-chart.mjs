// The Lifetime flows panel's price view (rails-ops
// reference/lifetime-flows-scrubber.md; ui-jobs 328, step 2).
// ---------------------------------------------------------------------------
// The panel stacks the value line over one held asset's price chart, one
// cursor for both, the events under them. The readout is the price chart's
// tip, shown while the chart has focus. Beside a pane the value line stands in
// the Chart tab over the scrubber (what moved each day as bars, and a line of
// marks), and the price chart under Figures' Risk and limits, or in Chart where
// the family has no such tab (`openPriceChart` lands on it); the cursor is one.
// At 390 a page with a pane has the event view in its place (lib/event-pane.mjs),
// and takes `checkEventView` alone: the figures are the ones 1280 reads. On a
// page with no pane both widths take the checks below.
// Per page, at 1280 and 390:
//   - the chart's panes stand, value over price, and the value line is the same
//     before and after the cursor's trip along the price chart;
//   - the strip draws no day the series lacks: every day drawn as observed is
//     a day of the page's own price answer, every day drawn carried is not;
//   - at three stops the readout's block (`data-price-block`, the value its
//     <Prov> carries as `source.block`) is the block of the answer's point on
//     the readout's day, and the price figure is inside a <Prov>;
//   - the how-to-read by the price chart (the events heading's "?", F7.1, or
//     its own under Risk and limits, F19.7) names the selected series;
//   - one events row under the charts, beside a pane the scrubber's;
//   - the price tip's list names each held asset with a series;
//   - the price tip's level line is hidden until its triangle toggle
//     (`data-flow-level-toggle`, F19.8) is pressed, and the chart's level line
//     is drawn either way (beside a pane the level is shown on open, and the
//     toggle, F19.12.1 on the price lines' heading, hides it);
//   - the date tip's chevron (`data-flow-events-toggle`, F5.1) opens the day's
//     events in a fixed-height list that stays open, at one height, as the
//     steps move the cursor (a page with a pane has no date tip).
// Pages: Aave V3 Core 0xfb93…2a71 and 0xfb45…750a (liquidated), whose answer
// is /api/aave-v3/flows, and whose chart opens on the health view (step 4,
// `checkHealth`); four Liquity V2 Troves, whose answer is
// /api/liquity-v2/prices/daily (checked over the answer's own days: before
// them the Trove's rows price the line): WETH 1022…0154 (open, read live),
// WETH 2241…2759 (open, redeemed several hundred times), rETH 1939…5964
// (redeemed, then liquidated on 5 Jun 2026) and WETH 8250…8317 (closed on
// 26 Oct 2026).
// On each Trove (step 3), against the Trove's rows (/api/trove/…/timeline):
//   - the price line carries no event or redemption marks (the events row
//     does);
//   - the liquidation level draws no day the Trove's life lacks: each day has
//     a row holding collateral and debt by its end, none after a liquidation;
//   - at the three stops, the level's <Prov> block is the block of the last
//     row holding both by the day's end (none at the live read), and the
//     runway's is the price's;
//   - a day with redemptions states the last one's redemption price at its block;
//   - on an open Trove the level's last point is today's and equals the
//     card's "Liquidates at", and the runway at the last stop is the card's;
//   - on the liquidated and the closed Trove the last stop reads "At close"
//     on the close day, and the price line draws no day after it (ruling 14);
//   - at 390 a tap on a row selects it, opens the event view and moves the
//     cursor to the event's day; Escape on the how-to-read leaves the view open.
// On a vault holder's page, whose rows keep a ⋮: at 390 it holds "View on chart",
// and a tap closes the drawer, moves the cursor to the event's day and brings
// the panel into view. On an Ebisu and an Asymmetry Trove the row is tapped, as
// on Liquity V2.
//
// The chart engine (ui-jobs 328 step 4c): the Liquity and Aave families draw
// on Lightweight Charts, one canvas for the value line and the price chart, one
// slider over it (`data-flow-strip-view="chart"`, its panes named by
// `data-flow-chart-panes`); a canvas leaves nothing in the DOM to read, so the
// page sets the drawn days and lines as data hooks (`[data-flow-lw-hooks]`:
// `data-price-line`, `data-liq-level`, `data-flow-value-line`). On the new
// engine the checks add: the time axis is drawn with no logo or notice on the
// chart (the site footer carries the attribution); it fits, opens on the whole
// life with the cursor at the right, spreads its pips; ⏮ ‹ › ⏭ in order at All
// and 30D, frozen and not, at 1280 and 390 with touch; the health view's older
// days a dotted series meeting the solid one (`data-price-meets`); and at 1280
// the wheel (`checkLwWheel`): over the chart it scrolls the page, Ctrl with it
// zooms, a sideways swipe pans; and at 1280, where the value line has a dotted
// stretch, a pointer walked along it keeps one tip open (`checkOldTipSteady`,
// ui-jobs 451). Aave V3 Prime 0xb8a4…715e (wstETH/WETH, more
// than 60 days with events, so its older health days are dotted) and EtherFi
// 0x0f2a…bbe take the health checks; SparkLend 0x1601…347e (no debt, so no
// health view) the price checks against its answer. Step 5 (the health view on SparkLend, Aave V3 Base and Seamless):
// SparkLend 0x070b…b113 (60 days read, its older days dotted) takes the price
// and health checks, and Aave V3 Base 0xe883…4cc8 (older days dotted) and
// Seamless 0x8182…7804 (every day read) the chart's checks and the health
// checks (`lwOnly`: their price answer is the knots). Aave V4 (step 5, its
// factors read from the spoke at each picked block): Main 0x7eac…fa09 (one
// collateral) takes the price and health checks, Main 0x7680…a65e (one
// collateral, older days dotted) and 0x7562…af18 (three collaterals, older
// days dotted) the health checks, and on each the picked collaterals' levels
// today match `assetLiqPrices` worked from the spoke's state and oracle now
// (`v4Spoke`, within 1 %: the head moves between the reads). Each health page also
// checks that an asset picked from the list draws its level. Moonwell,
// Compound V3 and Compound V2 (step 5, their factors read at each picked
// block): one borrower per family and chain takes the chart's and the health
// checks, today's figure against the card's chain read (`hf`) and each
// collateral's level today against ruling 7's from that read (`basket`, within
// 1.5 %), Moonwell Base 0x2d7a…9e9c (underwater) the health checks with no
// level. Step 4d moved every other family onto the engine: one position
// per family takes the chart's checks alone (`lwOnly`), its panes named
// (`panes`: "value" where the family has no price series, a pane per side
// where the sides have no common unit), and a one-day life (`priceOnly`) the
// price pane alone, with Home and End on its slider for the steps it does not
// draw. Where the page does not tie the chart to its timeline (no Sync to
// chart), a tap moves the cursor without freezing it and ⏭ brings it back.
// MakerDAO and Fluid (step 5, `ratio`): the view in the card's terms, the
// collateral ratio against the minimum ratio and the position ratio against
// the liquidation threshold (`checkRatio`); since step 8 Fluid's line is the
// threshold in force each day (`firstLine`, `steps`), each change a marker
// (Fluid 2156, open, two steps; 1334, closed, one). Dolomite (step 5, `ratio` with
// `noLevel`): the margin ratio against 1 + the account's margin ratio, since
// step 8 read at each picked event's block (`atBlock`: the first day's line
// against the route's answer; `sparse`: only days before the earliest read
// dotted), no level on a market's price. Liquity V1 (`v1`): the
// ETH price with the Trove's level at 110 %, today the card's "Liquidates at",
// a liquidated life's level ending on its liquidation day, the how-to-read
// naming Recovery Mode. Sky Savings (`share`): the share price (chi) in place
// of the sUSDS price, today the card's, no level, the how-to-read naming chi.
// The forks and Polaris (step 6, `level`, `checkLevelView`): Ebisu WBTC 3876
// (liquidated) and weETH 1065 (closed), whose level steps by the two minimums'
// ratio on 4 Jan 2026, Ebisu stcUSD 6774 (open on a shut-down branch
// whose pools the admin emptied, the one case where a shutdown ends
// liquidation: the overview states no "Liquidation price" and the level ends on
// the shutdown's day), the made-up Liquity V2 sample `shutdown` (its pool still
// holds collateral: the level runs to today, the overview's) and Basedollar cbETH 6846 (open:
// today's level the card's "Liquidates at"), Asymmetry ysyBOLD 4577, scrvUSD 2145
// and Basedollar wstETH 1150 (closed: the level ends that day), Polaris USDp
// 2420 and GOLDp 18 (open: today's level the card's price × 115 % ÷ its ratio),
// USDp 3732 and GOLDp 29 (liquidated); the how-to-read names the minimum.
// LlamaLend (step 6, `band`, `checkBand`): wstETH 0x95f1 (open), CRV 0x1aa5
// (in soft liquidation), 0xd76a (under its band), 0x61db and 0xa32e
// (liquidated), 0xbbc5 (closed): Health first, today the card's; the band stepping on event days,
// today the card's Bands; the tip's band words; the drawn band against the
// scales' placing at All, zoomed and panned. Step 8 (`changes`, `noChanges`):
// the markets' discount sets as markers on 0xd76a, 0x6bda (WETH, 6 % → 9.21 %)
// and 0x3722 (CRV, 8 % → 12 %), none on 0x1109 (sfrxETH, closed). MakerDAO's
// price feed (`feed`): the OSM source changes on 2028 and 31489, LSEV2-SKY-A
// 0x6a01's new feed and cap, UNIV2USDCETH-A 23227's replaced LP oracle, none
// on 31951 and 0x365f.
// The vault holder pages, Maple and Frankencoin (step 7, `shareLine`,
// `checkFamilyLine`): one holder per vault kind (Morpho Base 0x3d88, Aave
// Umbrella stkwaEthUSDC 0x5a2a, sGHO 0x1676, stata waEthUSDC 0xab67, Yearn
// 0xb634) draws its share price, each event day's point read at that event's
// block, today the card's top-row figure; Maple 0xc4ec its pool rate, today the
// card's exit rate; Frankencoin 0x4220 (its owner moved the price four times)
// and 0xdc18 the declared liquidation price alone, each event day's figure the
// MintingUpdate's, stepping where the rows moved it, today the position's
// price(); no level on any, the how-to-read naming the source.
// `FIXTURES=<regex>` runs the pages whose id matches.
//
// Run:  BASE_URL=http://localhost:3190 node scripts/verify/verify-lifetime-price-chart.mjs

import { chromium } from "./lib/browser.mjs";
import { BASE as HOST_BASE, hostFetch } from "./lib/host.mjs";
import { notChecked, passExit, shownRoute, pausedReason } from "./lib/shown-chains.mjs";
import { numberAbsence, rowCensus } from "./lib/row-numbers.mjs";
import { answerFrom, isBlockRead, keepAnswers } from "./lib/saved-block-reads.mjs";
import {
  drawsPane,
  figureTabKeys,
  FLOWS,
  EVENT_VIEW,
  closeEventView,
  openEventView,
  openPaneTab,
  openPriceChart,
  viewIs,
  openStanding,
  OVERVIEW_ONLY,
  PANE,
  PRICE_CHART,
  settledDate,
  STANDING,
} from "./lib/event-pane.mjs";

/** A click that goes to the opening or to today (components/shared/event-steps.tsx). */
const TO_END = { modifiers: ["Alt"] };
const BASE = (process.env.BASE_URL ?? HOST_BASE).replace(/\/$/, "");
/** Morpho's view (step 6): the card's LTV and LLTV, on the line under its
 *  Health factor headline (`lineFromHeadText`, ui-jobs 628), today's level the
 *  price its "Liquidates on a drop of" names; days between events dotted. */
const MORPHO_RATIO = {
  // Beside a pane the overview states the health factor in place of the ratio.
  paneHealth: true,
  label: "LTV",
  liquidates: "above",
  head: "health-factor",
  lineRow: "health-factor",
  lineFromHeadText: true,
  linePattern: /LLTV,? (\d+(?:\.\d+)?)%/,
  dropRow: "liquidation-drop",
  held: true,
  help: ["the market oracle's price", "fixed when the market was created", "drawn dotted"],
};
/** f(x)'s view (step 6): the card's debt ratio, its liquidation and
 *  rebalance lines (in the tips of "Liquidates at" and "Rebalances at",
 *  TO-DO-position-card 341; past the rebalance line the liquidation line is in
 *  the "Rebalances at" tip), today's levels those two stats; days between
 *  events dotted. */
const FX_RATIO = {
  label: "LTV",
  liquidates: "above",
  head: "debt-ratio",
  lineRow: "liquidation-at",
  lineTipRows: ["liquidation-at", "rebalance-at"],
  linePattern: /(\d+(?:\.\d+)?)%,? (?:liquidation line|from which a keeper can liquidate)/,
  warnRow: "rebalance-at",
  warnPattern: /(\d+(?:\.\d+)?)% rebalance line/,
  warnVerb: "Rebalances",
  levelRow: "liquidation-at",
  warnLevelRow: "rebalance-at",
  held: true,
  // The help names both lines in the docs' words since ui-jobs 638 (`8b3fb2a6`).
  help: [
    "the price each event was valued at",
    "the pool's liquidation line",
    "its rebalance line",
    "in force that day",
    "unchanged across this life",
  ],
};
/** Alchemix V3's view (steps 6 and 8): the card's LTV against its
 *  "Liquidation threshold", one over the lower bound read at each picked
 *  event's block (`atBlock`: the first day's line against the route's answer
 *  there); the share price's level today the price its "Drop to liquidation"
 *  names; days with no reading dotted. */
const alchemixRatio = (chain, alchemist) => ({
  label: "LTV",
  liquidates: "above",
  headRow: "ltv",
  lineRow: "liquidation-threshold",
  dropRow: "liquidates-on-drop",
  paneDrop: "Drop to liquidation",
  held: true,
  // eth-aleth/726 held collateral and no debt for 114 days before its mint.
  firstWithin: 160,
  help: ["the vault's share price", "liquidation threshold in force at each event", "drawn dotted"],
  atBlock: (block) => [
    `/api/chain/alchemix/bound-at-block?chain=${chain}&alchemist=${alchemist}&block=${block}`,
    (b) => (b?.lowerBound > 0 ? 1 / b.lowerBound : NaN),
  ],
});
const ALX_ETH_ALUSD = "0xeb83112d925268bede86654c13d423a987587e3e";
const ALX_ETH_ALETH = "0xfa995b6abc387376c3e7de5f6d394ab5b6bee26b";
const ALX_BASE_ALUSDB = "0xeb380d86eed275c9f2ed77745ab1b2ccf364bf7a";
/** Dolomite's view (steps 5 and 8): the margin ratio against 1 + the
 *  account's margin ratio read at each picked event's block; a day before
 *  the earliest read dotted. */
const dolomiteRatio = (owner, accountNumber, extra = {}) => ({
  label: "Margin ratio",
  liquidates: "below",
  head: "margin-ratio",
  lineRow: "liquidation-line",
  noLevel: true,
  sparse: true,
  help: ["the core's oracle price", "in force at each event, read at the block of each day's last event"],
  atBlock: (block) => [
    `/api/chain/dolomite/risk-at-block?owner=${owner}&accountNumber=${accountNumber}&block=${block}&markets=`,
    (b) => (b?.marginRatioForAccount > 0 ? 1 + b.marginRatioForAccount : null),
  ],
  ...extra,
});
/** A fork fixture's protocol activity: the route, the branch, the stable,
 *  and where the range read ends ("today" on an open Trove, "last" the last
 *  row's day). */
const forkPace = (fork, pace, unit, to) => ({ pace, paceFork: fork, paceUnit: unit, paceTo: to });

/** A Comet's health view, in Compound's docs' words since ui-jobs 629
 *  (`f9facc3d`, lib/compound/flows-health.ts): the borrow balance as a share of
 *  the liquidation point, debt ÷ Σ collateral × price × Liquidation CF, its
 *  red line at 100% and liquidatable above it. The inverse of the card's
 *  chain read `healthFactor` (liquidation capacity ÷ debt). */
const COMET_HEALTH = {
  label: "Liquidation point reached",
  line: /Liquidates above(, explain)?\s*100(\.0)?%/,
  inverse: true,
};

const PAGES = [
  {
    id: "aave-v3 0xfb93",
    path: "/ethereum/aave-v3/0xfb9395e0b216823c9a60d5dfcb8c6ef458232a71?market=core",
    answer: "/api/aave-v3/flows",
    health: true,
    // Step 8: the PoolConfigurator's threshold changes on held reserves.
    changes: { day: 19997, name: "LINK liquidation threshold", from: "68%", to: "71%", block: 20870218 },
  },
  // An e-mode life across twelve category threshold changes, each read at
  // its block (closed 28 Nov 2025).
  {
    id: "aave-v3 0xbc67 (e-mode)",
    endsClosed: true,
    path: "/ethereum/aave-v3/0xbc67df7a724e076a26e25e37648974dd99659be1?market=core",
    answer: "/api/aave-v3/flows",
    health: true,
    changes: {
      day: 20348,
      name: "E-Mode “PT-USDe USDe Nov 2025” liquidation threshold",
      from: "91.50%",
      to: "92%",
      block: 23382225,
    },
  },
  {
    id: "aave-v3 0xfb45 (liquidated)",
    endsClosed: true,
    path: "/ethereum/aave-v3/0xfb45f0e612424104753f2e2fc9507b3d082e750a?market=core",
    answer: "/api/aave-v3/flows",
    health: true,
  },
  {
    id: "aave-v3 prime 0xb8a4",
    path: "/ethereum/aave-v3/0xb8a451107a9f87fde481d4d686247d6e43ed715e?market=prime",
    answer: "/api/aave-v3/flows",
    health: true,
    noChanges: true,
  },
  {
    id: "aave-v3 etherfi 0x0f2a",
    path: "/ethereum/aave-v3/0x0f2a32f4f54ec9d52a193e9e3493fb5fea86cbbe?market=etherfi",
    answer: "/api/aave-v3/flows",
    health: true,
    noChanges: true,
    // A health factor near 50: every asset's level is more than ten times
    // from its price (ruling 15), so none is drawn.
    noLevel: true,
  },
  {
    id: "spark 0x1601",
    path: "/ethereum/spark/0x1601843c5e9bc251a3272907010afa41fa18347e",
    answer: "/api/spark/flows",
    query: "wallet=0x1601843c5e9bc251a3272907010afa41fa18347e",
    changes: { day: 20325, name: "WETH liquidation threshold", from: "83%", to: "86%", block: 23218581 },
  },
  {
    id: "spark 0x070b",
    path: "/ethereum/spark/0x070b8d1f8b63eba95db31c8e85ba536b3474b113",
    answer: "/api/spark/flows",
    query: "wallet=0x070b8d1f8b63eba95db31c8e85ba536b3474b113",
    health: true,
    timeline: "/api/spark/timeline?wallet=0x070b8d1f8b63eba95db31c8e85ba536b3474b113",
    changes: { day: 20325, name: "wstETH liquidation threshold", from: "80%", to: "84%", block: 23218581 },
  },
  // Closed 3 Oct 2025, the 25 Aug 2025 changes read at their block.
  {
    id: "spark 0xd914 (closed)",
    endsClosed: true,
    path: "/ethereum/spark/0xd9147bd9e9466036bc2897747bce3c9e13463090",
    lwOnly: true,
    health: true,
    timeline: "/api/spark/timeline?wallet=0xd9147bd9e9466036bc2897747bce3c9e13463090",
    changes: { day: 20325, name: "cbBTC liquidation threshold", from: "75%", to: "82%", block: 23218581 },
  },
  // In e-mode on wstETH: the reserve's change is drawn and moves nothing.
  {
    id: "spark 0xb3ca (e-mode)",
    path: "/ethereum/spark/0xb3ca090080db699aaf8f1b9a9a50de5d9e6c4cc1",
    lwOnly: true,
    health: true,
    timeline: "/api/spark/timeline?wallet=0xb3ca090080db699aaf8f1b9a9a50de5d9e6c4cc1",
    changes: { day: 20325, name: "wstETH liquidation threshold", from: "80%", to: "84%", block: 23218581 },
  },
  {
    id: "aave-v4 main 0x7eac",
    path: "/ethereum/aave-v4/spoke/main/0x7eac02864fbae93de38394a3e7b72a22e9b5fa09",
    answer: "/api/aave-v4/flows",
    query: "wallet=0x7eac02864fbae93de38394a3e7b72a22e9b5fa09&spoke=main",
    health: true,
    v4Spoke: "main",
    timeline: "/api/aave-v4/timeline?wallet=0x7eac02864fbae93de38394a3e7b72a22e9b5fa09&recent=1000",
  },
  {
    id: "aave-v4 main 0x7680",
    path: "/ethereum/aave-v4/spoke/main/0x7680c2d966cc3a82815ad92b00cb59da0dd2a65e",
    lwOnly: true,
    health: true,
    v4Spoke: "main",
    timeline: "/api/aave-v4/timeline?wallet=0x7680c2d966cc3a82815ad92b00cb59da0dd2a65e&recent=1000",
  },
  {
    id: "aave-v4 main 0x7562",
    path: "/ethereum/aave-v4/spoke/main/0x756281ae56c3d51bcdb0f46518ba1d148282af18",
    lwOnly: true,
    health: true,
    v4Spoke: "main",
    timeline: "/api/aave-v4/timeline?wallet=0x756281ae56c3d51bcdb0f46518ba1d148282af18&recent=1000",
  },
  // Base's two Pools answer in another shape (the knots): the chart's checks
  // and the health view's.
  {
    id: "aave-v3-base 0xe883",
    path: "/base/aave-v3/0xe883426b4fc84a7f5cc86415cabbef43e73a4cc8",
    lwOnly: true,
    health: true,
    timeline: "/api/chain/aave-v3-base/timeline?wallet=0xe883426b4fc84a7f5cc86415cabbef43e73a4cc8",
    noChanges: true,
  },
  {
    id: "aave-v3-base 0x0768 (closed)",
    endsClosed: true,
    path: "/base/aave-v3/0x0768d604c7df2571a83402e39a1cabbe25d89cc9",
    lwOnly: true,
    health: true,
    timeline: "/api/chain/aave-v3-base/timeline?wallet=0x0768d604c7df2571a83402e39a1cabbe25d89cc9",
    changes: { day: 19997, name: "wstETH liquidation threshold", from: "76%", to: "79%", block: 20495692 },
  },
  {
    id: "seamless 0x8182",
    path: "/base/seamless/0x818214d3494fbc4be4f450c50677e55987804206",
    lwOnly: true,
    health: true,
    timeline: "/api/chain/seamless/timeline?wallet=0x818214d3494fbc4be4f450c50677e55987804206",
    changes: { day: 20062, name: "cbETH liquidation threshold", from: "72%", to: "79%", block: 23320114 },
  },
  {
    id: "seamless 0x004e (closed)",
    endsClosed: true,
    // WETH against a WETH debt: the price cancels, so no level.
    noLevel: true,
    path: "/base/seamless/0x004ec6d1aee69c292e2598be595d7e71005975d4",
    lwOnly: true,
    health: true,
    timeline: "/api/chain/seamless/timeline?wallet=0x004ec6d1aee69c292e2598be595d7e71005975d4",
    changes: { day: 20062, name: "WETH liquidation threshold", from: "80%", to: "83%", block: 23320114 },
  },
  // Step 4d: one position per family on the chart's checks alone.
  // Step 5 (the health view on Moonwell, Compound V3 and Compound V2): each
  // borrower takes the chart's checks and the health checks, today's figure
  // against the card's chain read (`hf`) and each collateral's level today
  // against ruling 7's worked from that read (`basket`).
  {
    id: "moonwell 0x33a7",
    noChanges: true,
    path: "/ethereum/moonwell/0x33a7ec1055edd4cc35ef289156c7a7a078043474",
    creditShare: true,
    lwOnly: true,
    health: true,
    timeline: "/api/moonwell/timeline?wallet=0x33a7ec1055edd4cc35ef289156c7a7a078043474&limit=1000",
    hf: {
      url: "/api/chain/moonwell/position?wallet=0x33a7ec1055edd4cc35ef289156c7a7a078043474",
      field: "healthFactor",
    },
    basket: { url: "/api/chain/moonwell/position?wallet=0x33a7ec1055edd4cc35ef289156c7a7a078043474", kind: "ctoken" },
  },
  {
    id: "moonwell-base 0x98b8",
    changes: { day: 20206, name: "cbBTC collateral factor", from: "81%", to: "85%", block: 29545911 },
    path: "/base/moonwell/0x98b8d0621c1a79dcfc5a65d01abf9cfdd46aeb7a",
    lwOnly: true,
    health: true,
    timeline: "/api/chain/moonwell-base/timeline?wallet=0x98b8d0621c1a79dcfc5a65d01abf9cfdd46aeb7a",
    hf: {
      url: "/api/chain/moonwell-base/position?wallet=0x98b8d0621c1a79dcfc5a65d01abf9cfdd46aeb7a",
      field: "healthFactor",
    },
    basket: {
      url: "/api/chain/moonwell-base/position?wallet=0x98b8d0621c1a79dcfc5a65d01abf9cfdd46aeb7a",
      kind: "ctoken",
    },
  },
  // Underwater (bad debt, a health factor near 0): every level is more than
  // ten times from its price, so none is drawn.
  {
    id: "moonwell-base 0x2d7a",
    changes: { day: 20702, name: "tBTC collateral factor", from: "80%", to: "64%", block: 50935342 },
    path: "/base/moonwell/0x2d7a6b617f11b6755bfd3ab79f1d7cb963ff9e9c",
    lwOnly: true,
    health: true,
    noLevel: true,
    timeline: "/api/chain/moonwell-base/timeline?wallet=0x2d7a6b617f11b6755bfd3ab79f1d7cb963ff9e9c",
  },
  {
    id: "compound-v3 usdc 0x8279",
    noChanges: true,
    path: "/ethereum/compound-v3/usdc/0x8279b19fbd91a651d811d233c2de8562d6ed30a7",
    lwOnly: true,
    health: true,
    healthView: COMET_HEALTH,
    timeline: "/api/compound/timeline?wallet=0x8279b19fbd91a651d811d233c2de8562d6ed30a7&market=usdc&limit=1000",
    hf: {
      url: "/api/chain/compound/position?wallet=0x8279b19fbd91a651d811d233c2de8562d6ed30a7&market=usdc",
      field: "healthFactor",
    },
    basket: {
      url: "/api/chain/compound/position?wallet=0x8279b19fbd91a651d811d233c2de8562d6ed30a7&market=usdc",
      kind: "comet",
    },
  },
  {
    id: "compound-v3-base usdc 0x3a79",
    path: "/base/compound-v3/usdc/0x3a79bf27ff626b55c601f01666bc522cc65eb852",
    lwOnly: true,
  },
  {
    id: "compound-v3-base usdc 0x2f42",
    noChanges: true,
    path: "/base/compound-v3/usdc/0x2f42b066069945a71100aef832afdbe14d954e4b",
    lwOnly: true,
    health: true,
    healthView: COMET_HEALTH,
    timeline: "/api/chain/compound-base/timeline?wallet=0x2f42b066069945a71100aef832afdbe14d954e4b",
    hf: {
      url: "/api/chain/compound-base/wallet?wallet=0x2f42b066069945a71100aef832afdbe14d954e4b",
      field: "healthFactor",
      market: "usdc",
    },
    basket: {
      url: "/api/chain/compound-base/wallet?wallet=0x2f42b066069945a71100aef832afdbe14d954e4b",
      kind: "comet",
      market: "usdc",
    },
  },
  {
    id: "compound-v3-arbitrum usdc 0x13ad",
    noChanges: true,
    path: "/arbitrum/compound-v3/usdc/0x13adb56198ea3e0789c28a5528c07b4d5d674ce3",
    lwOnly: true,
    health: true,
    healthView: COMET_HEALTH,
    timeline: "/api/chain/compound-arbitrum/timeline?wallet=0x13adb56198ea3e0789c28a5528c07b4d5d674ce3",
    hf: {
      url: "/api/chain/compound-arbitrum/wallet?wallet=0x13adb56198ea3e0789c28a5528c07b4d5d674ce3",
      field: "healthFactor",
      market: "usdc",
    },
    basket: {
      url: "/api/chain/compound-arbitrum/wallet?wallet=0x13adb56198ea3e0789c28a5528c07b4d5d674ce3",
      kind: "comet",
      market: "usdc",
    },
  },
  {
    id: "compound-v2 0x6217",
    changes: { day: 19430, name: "WBTC collateral factor", from: "70%", to: "60%", block: 16826903 },
    path: "/ethereum/compound-v2/0x6217c008da6ea46b6db500695287d77d03f79a42",
    lineShare: true,
    lwOnly: true,
    health: true,
    timeline: "/api/compound-v2/timeline?wallet=0x6217c008da6ea46b6db500695287d77d03f79a42&limit=1000",
    hf: {
      url: "/api/chain/compound-v2/position?wallet=0x6217c008da6ea46b6db500695287d77d03f79a42",
      field: "healthReplica",
    },
  },
  // Liquidated once, two collaterals in reach of a level (0x6217's are not).
  {
    id: "compound-v2 0xb074",
    changes: { day: 19948, name: "USDC collateral factor", from: "85.50%", to: "84.50%", block: 20519734 },
    path: "/ethereum/compound-v2/0xb07421eecdb730794b3a7e76e54e7683c3687d8b",
    lineShare: true,
    lwOnly: true,
    health: true,
    timeline: "/api/compound-v2/timeline?wallet=0xb07421eecdb730794b3a7e76e54e7683c3687d8b&limit=1000",
    hf: {
      url: "/api/chain/compound-v2/position?wallet=0xb07421eecdb730794b3a7e76e54e7683c3687d8b",
      field: "healthReplica",
    },
    basket: {
      url: "/api/chain/compound-v2/position?wallet=0xb07421eecdb730794b3a7e76e54e7683c3687d8b",
      kind: "ctoken",
    },
  },
  // Step 8 (the collateral factor changes on Compound V3, V2 and Moonwell,
  // from the setters' logs): a Comet's at the upgrade that carried it, a
  // Comptroller's at its block; each a marker (`changes`), and a life with
  // none draws none (`noChanges`, above on 0x33a7, 0x8279, 0x2f42 and 0x13ad).
  // Compound V3 0x072f (open, wstETH 87 → 85 % on 6 Aug 2025 and 85 → 86 %
  // on 15 Nov 2025, both between its events), 0x7829 (closed 21 Aug 2025,
  // after the first; the second outside the life), Base USDbC 0xb4f7 (WETH
  // 84 → 74 % and 74 → 64 %), Arbitrum 0x6ed2 (WETH 90 → 88 %); Compound V2
  // 0x0f8e (closed, after the last change); Moonwell Base 0x54ec (closed,
  // four tBTC and USDC changes).
  {
    id: "compound-v3 usdc 0x072f (two upgrades between events)",
    path: "/ethereum/compound-v3/usdc/0x072fc633b8546af8e2a242b36697267835734076",
    lwOnly: true,
    health: true,
    healthView: COMET_HEALTH,
    timeline: "/api/compound/timeline?wallet=0x072fc633b8546af8e2a242b36697267835734076&market=usdc&limit=1000",
    changes: { day: 20306, name: "wstETH liquidation collateral factor", from: "87%", to: "85%", block: 23084176 },
  },
  {
    id: "compound-v3 usdc 0x7829 (closed)",
    path: "/ethereum/compound-v3/usdc/0x782949470ddd695ce5cf506a2faff476ffdf6799",
    lwOnly: true,
    changes: {
      day: 20306,
      name: "wstETH liquidation collateral factor",
      from: "87%",
      to: "85%",
      block: 23084176,
      outside: 20407,
    },
  },
  {
    id: "compound-v3-base usdbc 0xb4f7",
    path: "/base/compound-v3/usdbc/0xb4f73453748396bf3a1c99b860d9932477807fa4",
    lwOnly: true,
    changes: { day: 20014, name: "WETH liquidation collateral factor", from: "84%", to: "74%", block: 21219146 },
  },
  {
    id: "compound-v3-arbitrum usdc 0x6ed2",
    path: "/arbitrum/compound-v3/usdc/0x6ed20ad6824302825bc92573f65c286f27e75a4e",
    lwOnly: true,
    health: true,
    healthView: COMET_HEALTH,
    timeline: "/api/chain/compound-arbitrum/timeline?wallet=0x6ed20ad6824302825bc92573f65c286f27e75a4e",
    changes: { day: 20194, name: "WETH liquidation collateral factor", from: "90%", to: "88%", block: 326916536 },
  },
  {
    id: "compound-v2 0x0f8e (closed, no change)",
    path: "/ethereum/compound-v2/0x0f8e3711c5be6f91fb86e54d148b0efffc82b0e0",
    lwOnly: true,
    noChanges: true,
  },
  {
    id: "moonwell-base 0x54ec (closed)",
    path: "/base/moonwell/0x54ecb3397b0bf31cb0b81eb2444e2a7b32507d8b",
    lwOnly: true,
    changes: { day: 20403, name: "tBTC collateral factor", from: "85%", to: "84%", block: 38046922 },
  },
  // Step 5 (the health view in the card's terms on MakerDAO and Fluid):
  // each page opens on the card's ratio against its line (`ratio`), today's
  // ratio, line and level the card's, the line at the first day the ilk
  // read's (Maker) or the one in force at the first event (Fluid), no day dotted,
  // and the how-to-read naming the source. Maker 2028 (ETH-A, 150% → 145 %
  // in its life), 31489 (WBTC-A, liquidated 5 Jun 2026); Fluid 6 and 8538
  // (liquidated in part, open).
  {
    id: "makerdao 2028",
    path: "/ethereum/makerdao/2028",
    lwOnly: true,
    unit: "USD",
    changes: { day: 18866, name: "Minimum ratio", from: "150%", to: "145%", block: 13108692 },
    // Step 8: the ETH OSM's source change in the life (24 Mar 2025).
    feed: { words: ["OSM source Median ETHUSD → Chronicle ETH/USD"] },
    ratio: {
      label: "Collateral ratio",
      liquidates: "below",
      head: "collateral-ratio",
      lineRow: "minimum-ratio",
      levelRow: "liquidates-at",
      ilk: "ETH-A",
      help: ["the OSM price", "the Spotter's minimum ratio"],
    },
  },
  {
    id: "makerdao 31489 (liquidated)",
    path: "/ethereum/makerdao/31489",
    lwOnly: true,
    // The fee set of 27 Oct 2025, and the WBTC-A sets after the liquidation
    // (13.50 % on 6 Jun 2026) unmarked; every set in the life against the log.
    changes: {
      day: 20388,
      name: "Stability fee",
      from: "12.75%",
      to: "13.00%",
      block: 23670008,
      outside: 20610,
      feeLog: "WBTC-A",
    },
    // Step 8: the WBTC OSM's source change in the life (14 Jan 2025).
    feed: { words: ["OSM source Median BTCUSD → Chronicle BTC/USD"] },
    ratio: {
      label: "Collateral ratio",
      liquidates: "below",
      head: "collateral-ratio",
      lineRow: "minimum-ratio",
      levelRow: "liquidates-at",
      ilk: "WBTC-A",
      help: ["the OSM price", "the Spotter's minimum ratio"],
    },
  },
  // Step 8 (`feed`): the ilk's price feed changes as markers. LSEV2-SKY-A
  // 0x6a01 (open): PIP_SKY → LOCKSTAKE_ORACLE capped at $0.04 (8 Oct 2025)
  // and the cap to $0.025 (15 Dec 2025); UNIV2USDCETH-A 23227 (closed 2021):
  // the LP oracle replaced under one chainlog key; none on ETH-A 31951
  // (closed 2025) and LSEV2-SKY-A 0x365f (opened after the last cap set).
  {
    id: "makerdao 0x6a01 (LSEV2-SKY-A, feed and cap)",
    path: "/ethereum/makerdao/0x6a010b5eae917d9e1d3b21e8129f8846f39c8c41",
    lwOnly: true,
    changes: {
      day: 20369,
      name: "Price feed",
      from: "PIP_SKY (OSM, SKY/USD)",
      to: "LOCKSTAKE_ORACLE (capped at $0.04)",
      block: 23534264,
    },
    feed: {
      words: ["Price feed PIP_SKY (OSM, SKY/USD) → LOCKSTAKE_ORACLE (capped at $0.04)", "Price cap $0.04 → $0.025"],
    },
  },
  {
    id: "makerdao 23227 (UNIV2USDCETH-A, LP oracle replaced)",
    path: "/ethereum/makerdao/23227",
    lwOnly: true,
    changes: {
      day: 18772,
      name: "Price feed",
      from: "PIP_UNIV2USDCETH 0xecb0…72be",
      to: "PIP_UNIV2USDCETH 0xf751…e52a",
      block: 12503924,
    },
    feed: { words: ["Price feed PIP_UNIV2USDCETH 0xecb0…72be → PIP_UNIV2USDCETH 0xf751…e52a"] },
  },
  {
    id: "makerdao 31951 (ETH-A, no feed change)",
    path: "/ethereum/makerdao/31951",
    lwOnly: true,
    feed: { none: true },
  },
  {
    id: "makerdao 0x365f (LSEV2-SKY-A, no feed change)",
    path: "/ethereum/makerdao/0x365f19fdce38310e2b20ee977eafaa3b02a65e83",
    lwOnly: true,
    feed: { none: true },
  },
  // Step 5 on Dolomite, Liquity V1 and Sky Savings. Dolomite 0x49d6 (closed
  // 16 Oct 2026), 0x65a9 (open, two markets a side) and 0xce8b (open,
  // liquidated before); Liquity V1 0x04ca (open) and 0xf932 life 2
  // (liquidated 5 Nov 2025); Sky 0x176f (open) and 0x0000…83eb (closed).
  {
    id: "dolomite 0x49d6 (closed)",
    path: "/ethereum/dolomite/0x49d62ca7ab8e28f7a28d9abadf84fe8b45e3caf6/15809042418583418827551470108194220080728327193143889538122062408455944908946",
    lwOnly: true,
    ratio: dolomiteRatio(
      "0x49d62ca7ab8e28f7a28d9abadf84fe8b45e3caf6",
      "15809042418583418827551470108194220080728327193143889538122062408455944908946",
    ),
  },
  {
    id: "dolomite 0x65a9",
    path: "/ethereum/dolomite/0x65a9e8ce4570624a84cbaf7e0540bd7d706b241f/32240150336664509314013882100458201794439878083374431556084268488477773350727",
    lwOnly: true,
    ratio: dolomiteRatio(
      "0x65a9e8ce4570624a84cbaf7e0540bd7d706b241f",
      "32240150336664509314013882100458201794439878083374431556084268488477773350727",
    ),
  },
  {
    id: "dolomite 0xce8b (liquidated before)",
    path: "/ethereum/dolomite/0xce8bb478053d602adf6c38a53ccd1c8e19be907a/32240150336664509314013882100458201794439878083374431556084268488477773350727",
    lwOnly: true,
    ratio: dolomiteRatio(
      "0xce8bb478053d602adf6c38a53ccd1c8e19be907a",
      "32240150336664509314013882100458201794439878083374431556084268488477773350727",
    ),
  },
  // Step 8: Dolomite 0x0aaf (closed 29 Aug 2025; its line 111.11% →
  // 117.65 % on 10 Aug 2025, the read that first shows the account's override
  // gone, with debt on both days) and 0x6c26
  // (open; weETH's margin premium 6.25% → 3.66 % on 4 Feb 2026, a marker,
  // the line kept by the account's override).
  {
    id: "dolomite 0x0aaf (closed, override step)",
    path: "/ethereum/dolomite/0x0aaf897d06b50a415824ab4fa00e845236fc9f69/45058837244567983852475267108604456366341992727621759411173494977889038878813",
    lwOnly: true,
    ratio: dolomiteRatio(
      "0x0aaf897d06b50a415824ab4fa00e845236fc9f69",
      "45058837244567983852475267108604456366341992727621759411173494977889038878813",
      { steps: [[20310, 1.1111111111111112, 1.1764705882352942]] },
    ),
  },
  {
    id: "dolomite 0x6c26 (weETH premium marker)",
    path: "/ethereum/dolomite/0x6c2693f5a936f37ed03cfa8465bf2d8beff19a0f/53264634398202998011678213589718677637041677243442662116055745019972740369638",
    lwOnly: true,
    changes: { day: 20488, name: "weETH margin premium", from: "6.25%", to: "3.66%", block: 24384982 },
    ratio: dolomiteRatio(
      "0x6c2693f5a936f37ed03cfa8465bf2d8beff19a0f",
      "53264634398202998011678213589718677637041677243442662116055745019972740369638",
    ),
  },
  {
    id: "fluid 6",
    path: "/ethereum/fluid/6",
    lwOnly: true,
    ratio: {
      label: "Debt to collateral ratio",
      liquidates: "above",
      head: "position-ratio",
      lineRow: "liquidates-above",
      fluid: "/api/chain/fluid/position?nft=6",
      help: ["the vault oracle's price", "steps where Fluid governance changed it"],
      // No change inside the life: the how-to-read names no markers.
      helpNot: ["each change a pink diamond"],
    },
  },
  {
    id: "fluid 8538 (liquidated)",
    path: "/ethereum/fluid/8538",
    lwOnly: true,
    ratio: {
      label: "Debt to collateral ratio",
      liquidates: "above",
      head: "position-ratio",
      lineRow: "liquidates-above",
      fluid: "/api/chain/fluid/position?nft=8538",
      help: ["the vault oracle's price", "steps where Fluid governance changed it"],
      // No change inside the life: the how-to-read names no markers.
      helpNot: ["each change a pink diamond"],
    },
  },
  // Step 8 (the threshold in force each day, /api/fluid/threshold-history):
  // #2156 (cbBTC/USDC, open) 85 % at its first event, 88 % from 11 Oct 2024,
  // 90 % from 21 May 2025; #1334 (WBTC/USDT, closed 25 Sep 2024) 85 %, 88 %
  // from 18 Aug 2024, the vault's 21 May 2025 change after its close unmarked.
  {
    id: "fluid 2156 (two threshold steps)",
    path: "/ethereum/fluid/2156",
    lwOnly: true,
    changes: { day: 20007, name: "Liquidation threshold", from: "85%", to: "88%", block: 20944531 },
    ratio: {
      label: "Debt to collateral ratio",
      liquidates: "above",
      head: "position-ratio",
      lineRow: "liquidates-above",
      fluid: "/api/chain/fluid/position?nft=2156",
      firstLine: 0.85,
      steps: [
        [20007, 0.85, 0.88],
        [20229, 0.88, 0.9],
      ],
      help: [
        "the vault oracle's price",
        "steps where Fluid governance changed it",
        "each change a pink diamond on the events row",
      ],
    },
  },
  {
    id: "fluid 1334 (closed, one threshold step)",
    path: "/ethereum/fluid/1334",
    lwOnly: true,
    changes: {
      day: 19953,
      name: "Liquidation threshold",
      from: "85%",
      to: "88%",
      block: 20556431,
      outside: 20229,
    },
    ratio: {
      label: "Debt to collateral ratio",
      liquidates: "above",
      head: "position-ratio",
      lineRow: "liquidates-above",
      fluid: "/api/chain/fluid/position?nft=1334",
      firstLine: 0.85,
      steps: [[19953, 0.85, 0.88]],
      help: [
        "the vault oracle's price",
        "steps where Fluid governance changed it",
        "each change a pink diamond on the events row",
      ],
    },
  },
  {
    id: "liquity-v1 0x04ca",
    path: "/ethereum/liquity-v1/0x04ca2a945ccba92ca2443024c07c99f81e71547f?epoch=1",
    lwOnly: true,
    v1: "open",
  },
  {
    id: "liquity-v1 0xf932 (liquidated)",
    path: "/ethereum/liquity-v1/0xf9324746fcdc2e018d7feac2293490ddbab56759?epoch=2",
    lwOnly: true,
    v1: "liquidated",
    liqTs: 1762305995,
  },
  {
    id: "sky-savings 0x176f",
    path: "/ethereum/sky-savings/0x176f3dab24a159341c0509bb36b833e7fdd0a132",
    lwOnly: true,
    valueLine: /^the balance's value in USD$/,
    changes: { day: 20657, name: "Savings Rate", from: "3.60%", to: "3.52%", block: 25596101 },
    share: true,
  },
  {
    id: "sky-savings 0x0000…83eb (closed)",
    path: "/ethereum/sky-savings/0x000000000000deaacbb476761b12b99b22b583eb",
    lwOnly: true,
    share: true,
  },
  // Morpho (step 6): the LTV against the market's LLTV, the collateral's
  // level debt ÷ (collateral × LLTV); a lender's position draws the value
  // pane alone.
  {
    id: "morpho 0xebb8",
    path: "/ethereum/morpho/ebd23a871b52e0a8c92bd719f4413600101b69e946cb72923b3a33fb5bc6ec85-0xebb870a0aaaa7bc55ead925d03a4af4a8db79a03",
    lwOnly: true,
    ratio: MORPHO_RATIO,
  },
  {
    id: "morpho 0x594c (liquidated)",
    path: "/ethereum/morpho/66cd49c47e1178e2c446ea9ebb94cc4b0a98448b1616c471a0733c23e98d658d-0x594c5ee5a326295ff6212c31bb3311747d3bd562",
    lwOnly: true,
    ratio: { ...MORPHO_RATIO, endDay: 20749 },
  },
  {
    id: "morpho-base 0x9f03 (lender)",
    path: "/base/morpho/0x9f03da73cf0f3a141404af735c16cf17427d81db/0xc9658cac13a9b9b5c1ebaa8ce19c735283cc761ff528d149a7221047bb7fab45",
    lwOnly: true,
    panes: "value",
  },
  {
    id: "morpho-base 0xb977",
    path: "/base/morpho/0xb97771daf3551e162be6185605d51a463067b671/0x9103c3b4e834476c9a62ea009ba2c884ee42e94e6e314a26f04d312434191836",
    lwOnly: true,
    ratio: MORPHO_RATIO,
  },
  {
    id: "morpho-base 0x0d67 (liquidated)",
    path: "/base/morpho/0x0d6772586c7d99fbe0a445fd8256a29d732e618a/0x4f55f2f1a4bcb77aa6c84da2fde5641ef0baf8dee41015efbc8e606139d34fd3",
    lwOnly: true,
    ratio: { ...MORPHO_RATIO, endDay: 20736 },
  },
  // The forks and Polaris (step 6): the collateral's price with the level
  // against the minimum in force each day. The forks' protocol activity
  // (ui-jobs 452) is their branch's redemptions in the fork's stable, read to
  // today on an open Trove and to the last row's day otherwise.
  {
    id: "ebisu wbtc 3876 (liquidated, MCR step)",
    ...forkPace("ebisu", "WBTC", "ebUSD", "last"),
    path: "/ethereum/ebisu/wbtc/38767992399838988350336392758823407708425408086117331868518504752269504506657",
    lwOnly: true,
    level: {
      asset: "WBTC",
      endDay: 20489,
      step: { day: 20457, ratio: 120 / 132 },
      help: ["132% until 4 Jan 2026, 120% since"],
    },
  },
  {
    id: "ebisu weeth 1065 (closed, MCR step)",
    ...forkPace("ebisu", "weETH", "ebUSD", "last"),
    path: "/ethereum/ebisu/weeth/106525219326064530299176858413070691994107358379893271777150080609961810096862",
    lwOnly: true,
    changes: { day: 20457, name: "Minimum Collateral Ratio", from: "128%", to: "120%", block: 24160712 },
    level: {
      asset: "weETH",
      endDay: 20624,
      step: { day: 20457, ratio: 120 / 128 },
      help: ["128% until 4 Jan 2026, 120% since"],
    },
  },
  {
    id: "ebisu stcusd 6774",
    ...forkPace("ebisu", "stcUSD", "ebUSD", "today"),
    path: "/ethereum/ebisu/stcusd/6774201543947923016744174294482881587816035374101342731108014726689376691497",
    lwOnly: true,
    level: {
      asset: "stcUSD",
      card: "liquidates-at",
      // Shut down 20 Aug 2026 22:37 UTC (ui-jobs 612): the level ends that day.
      shutdownDay: 20685,
      help: [
        "115% Minimum Collateral Ratio (MCR), which no governance log has moved",
        "It ends on 20 Aug 2026, when the branch shut down.",
      ],
    },
  },
  {
    // Made up, on Ebisu's weETH branch, which its admin shut down and emptied:
    // the state of 6774 above from a saved sample, with nothing read live.
    id: "ebisu weeth emptied sample",
    path: "/ethereum/ebisu/weETH/50000000000000000000000000000000000000000000000000000000000000000000000000001?fixture=sample",
    lwOnly: true,
    panes: "value,price",
    level: {
      asset: "weETH",
      card: "liquidates-at",
      shutdownDay: 20685,
      help: ["It ends on 20 Aug 2026, when the branch shut down."],
    },
  },
  {
    // Made up: a WETH Trove as if its branch had shut down on 13 Dec 2026 (day
    // 20800), its pool still holding collateral.
    id: "liquity-v2 weth shutdown sample",
    path: "/ethereum/liquity-v2/trove/WETH/3699940815114150029457769178789936292520336494685621842487556598418101648892?fixture=shutdown",
    lwOnly: true,
    panes: "value,price",
    level: {
      asset: "WETH",
      card: "liquidates-at",
      runsPast: 20800,
      help: ["Interest stopped on 13 Dec 2026, when the branch shut down."],
    },
  },
  {
    // Closed on 8 Nov 2026 00:10 UTC (day 20765): no "Liquidates at" since.
    id: "asymmetry scrvusd 2145 (closed)",
    ...forkPace("asymmetry", "scrvUSD", "USDaf", "last"),
    path: "/ethereum/asymmetry/scrvusd/21455407195608252231693499135014282170032223495298941722085434215551435526302",
    lwOnly: true,
    level: { asset: "scrvUSD", endDay: 20765, help: ["today's 90.91% Max LTV, held across the life"] },
  },
  {
    id: "asymmetry ysybold 4577 (closed)",
    ...forkPace("asymmetry", "ysyBOLD", "USDaf", "last"),
    path: "/ethereum/asymmetry/ysybold/45771828629529054463940548704077640517998892185928814218152521258795699925919",
    lwOnly: true,
    level: { asset: "ysyBOLD", endDay: 20392, help: ["today's", "Max LTV, held across the life"] },
  },
  {
    id: "basedollar cbeth 6846",
    ...forkPace("basedollar", "cbETH", "BD", "today"),
    path: "/base/basedollar/cbeth/68469010491365517650601323854262902343759121653681014133081846278487342428277",
    lwOnly: true,
    level: {
      asset: "cbETH",
      card: "liquidates-at",
      help: ["today's", "held across the life", "redemption and liquidation rows alone"],
    },
  },
  {
    id: "basedollar wsteth 1150 (closed)",
    ...forkPace("basedollar", "wstETH", "BD", "last"),
    path: "/base/basedollar/wsteth/115054813357214655434932038880034226794865662069657988027541148413367718171377",
    lwOnly: true,
    // Redeemed to no debt on 28 Sep 2026, closed the day after: the level
    // ends with the debt.
    level: { asset: "wstETH", endDay: 20724, help: ["redemption and liquidation rows alone"] },
  },
  {
    id: "polaris usdp 2420",
    path: "/sepolia/polaris/usdp/2420",
    lwOnly: true,
    // The first set inside the life; the set before it is in force at no row.
    changes: { day: 20704, name: "Primary rate", from: "", to: "4.37%", block: 11660977 },
    level: { asset: "pETH", card: "polaris", help: ["debt × 115%", "the market's minimum"] },
  },
  {
    id: "polaris usdp 3732 (liquidated)",
    path: "/sepolia/polaris/usdp/3732",
    lwOnly: true,
    level: { asset: "pETH", endDay: 20734, help: ["debt × 115%", "the market's minimum"] },
  },
  {
    id: "polaris goldp 18",
    path: "/sepolia/polaris/goldp/18",
    lwOnly: true,
    level: { asset: "pETH", card: "polaris", help: ["debt × 115%", "the market's minimum"] },
  },
  {
    id: "polaris goldp 29 (liquidated)",
    path: "/sepolia/polaris/goldp/29",
    lwOnly: true,
    level: { asset: "pETH", endDay: 20709, help: ["debt × 115%", "the market's minimum"] },
  },
  // f(x) (steps 6 and 8): the LTV against the pool's liquidation line, its
  // rebalance line the dashed line short of it, both in force
  // each day (the event reads and the pool's setter logs); the collateral's
  // two levels. Neither pool has moved a ratio since its initialisation
  // (28 Oct 2026), so no life has a marker; the change path is checked
  // offline (verify-threshold-at-block.ts).
  { id: "fx wsteth-249", path: "/ethereum/fx/wsteth-249", lwOnly: true, ratio: FX_RATIO, noChanges: true },
  { id: "fx wbtc-78", path: "/ethereum/fx/wbtc-78", lwOnly: true, ratio: FX_RATIO, noChanges: true },
  {
    id: "fx wsteth-110 (liquidated)",
    path: "/ethereum/fx/wsteth-110",
    lwOnly: true,
    ratio: { ...FX_RATIO, endDay: 20121 },
    noChanges: true,
  },
  // LlamaLend (step 6, `band`, `checkBand`): the card's Health first, its
  // line at 0; the collateral's soft-liquidation band shaded on its price,
  // stepping at events, today the card's Bands; the tip's in-band words.
  // An open life and one in soft liquidation go stale when their owner or a
  // liquidator closes them (0xeb2c repaid 30 Oct 2026, 0xa32e was liquidated
  // 29 Oct 2026, and 0xe5b2, a dust debt, on 4 Nov 2026). 0x95f1 has sat well
  // above its band for months; 0x1aa5 (51K crvUSD, health 27 % on 6 Nov 2026)
  // has been in its band, untouched, since Aug 2026. Re-pick from
  // /api/llamalend/positions (status open, inSoftLiq, health above 0).
  {
    id: "llamalend 0x95f1 (wstETH, open)",
    path: "/ethereum/llamalend/0x100daa78fc509db39ef7d04de0c1abd299f4c6ce/0x95f1872c2c63f54072bd42f68beee71e0d6f67d3",
    lwOnly: true,
    band: { asset: "wstETH" },
  },
  {
    id: "llamalend 0x1aa5 (CRV, in soft liquidation)",
    path: "/ethereum/llamalend/0xeda215b7666936ded834f76f3fbc6f323295110a/0x1aa53cb3400b7733b32fd8405e3784803eff5012",
    lwOnly: true,
    band: { asset: "CRV", place: "inside" },
  },
  {
    id: "llamalend 0xa32e (liquidated from soft liquidation)",
    path: "/ethereum/llamalend/0x100daa78fc509db39ef7d04de0c1abd299f4c6ce/0xa32ea34ac816397e3312423f88229b24d1ae0d5d",
    lwOnly: true,
    band: { asset: "wstETH", closed: true },
  },
  {
    id: "llamalend 0xd76a (under its band, liquidatable)",
    path: "/ethereum/llamalend/0xeda215b7666936ded834f76f3fbc6f323295110a/0xd76aa47f1ad6ce7f78ddcd4643a85c87b7e7c047",
    lwOnly: true,
    band: { asset: "CRV", place: "below" },
    // Step 8: the CRV market's discount changes after its last event, kept 8 %.
    changes: { day: 20415, name: "Liquidation discount", from: "8%", to: "12%", block: 23861548 },
  },
  // Step 8 (`changes`): the market's discount sets as markers; the position
  // takes a new liquidation discount at its owner's next event, where the
  // read steps the line, so no read is made at the change.
  {
    id: "llamalend 0x6bda (WETH, 6% → 9.21 %)",
    path: "/ethereum/llamalend/0xa920de414ea4ab66b97da1bfe9e6eca7d4219635/0x6bda04643f10782308515650dcfb05c672266332",
    lwOnly: true,
    band: { asset: "WETH", place: "below" },
    changes: { day: 20433, name: "Liquidation discount", from: "6%", to: "9.21%", block: 23989153 },
  },
  // The same life's rate policy swap: each side named by its kind and main
  // setting, its address linked to Etherscan.
  {
    id: "llamalend 0x6bda (WETH, rate policy replaced)",
    path: "/ethereum/llamalend/0xa920de414ea4ab66b97da1bfe9e6eca7d4219635/0x6bda04643f10782308515650dcfb05c672266332",
    lwOnly: true,
    changes: {
      day: 20475,
      name: "Rate policy replaced",
      from: "Aggregate, base 9.9%",
      to: "Aggregate, base 11.55%",
      block: 24290603,
      links: [
        "https://etherscan.io/address/0x8c5a7f011f733fbb0a6c969c058716d5ce9bc933",
        "https://etherscan.io/address/0x07491d124ddb3ef59a8938fcb3ee50f9fa0b9251",
      ],
    },
  },
  {
    id: "llamalend 0x3722 (CRV, 8% → 12 %, taken)",
    path: "/ethereum/llamalend/0xeda215b7666936ded834f76f3fbc6f323295110a/0x37223d079dedc6a96d6415ee4850748d226ee5bf",
    lwOnly: true,
    band: { asset: "CRV" },
    changes: { day: 20415, name: "Liquidation discount", from: "8%", to: "12%", block: 23861548 },
  },
  {
    id: "llamalend 0x1109 (sfrxETH, closed, no change)",
    path: "/ethereum/llamalend/0x8472a9a7632b173c8cf3a86d3afec50c35548e76/0x1109297e392d92c1613fdbdf30579a0215c20da9",
    lwOnly: true,
    band: { asset: "sfrxETH", closed: true },
    noChanges: true,
  },
  {
    id: "llamalend 0x61db (liquidated)",
    path: "/ethereum/llamalend/0x100daa78fc509db39ef7d04de0c1abd299f4c6ce/0x61db9ae37238e7c090708aa67e808cdc61a0634b",
    lwOnly: true,
    band: { asset: "wstETH", closed: true },
  },
  {
    id: "llamalend 0xbbc5 (closed)",
    path: "/ethereum/llamalend/0x4e59541306910ad6dc1dac0ac9dfb29bd9f15c67/0xbbc52d0a3fe57144d0323adf5f76ca082d070bfe",
    lwOnly: true,
    band: { asset: "WBTC", closed: true },
  },
  // Alchemix V3 (steps 6 and 8, `ratio` and `alchemix`): the LTV against
  // the liquidation threshold read at each picked event's block, over the
  // vault's share price per reading.
  // Ethereum eth-alusd/1142 (open, 61 line redemptions) and eth-aleth/726
  // (closed with its collateral 26 Oct 2026); Base base-alusdb/23 (open) and
  // base-alusdb/29 (closed with its collateral). No Alchemist position has
  // been liquidated on either chain.
  {
    id: "alchemix eth-alusd/1142",
    path: "/ethereum/alchemix/eth-alusd/1142",
    lwOnly: true,
    unit: "token",
    ratio: alchemixRatio(1, ALX_ETH_ALUSD),
    alchemix: true,
  },
  {
    id: "alchemix eth-aleth/726 (closed)",
    path: "/ethereum/alchemix/eth-aleth/726",
    lwOnly: true,
    ratio: alchemixRatio(1, ALX_ETH_ALETH),
    alchemix: { closed: true },
  },
  {
    id: "alchemix base-alusdb/23",
    path: "/base/alchemix/base-alusdb/23",
    lwOnly: true,
    unit: "token",
    ratio: alchemixRatio(8453, ALX_BASE_ALUSDB),
    alchemix: true,
  },
  {
    id: "alchemix base-alusdb/29 (closed)",
    path: "/base/alchemix/base-alusdb/29",
    lwOnly: true,
    ratio: alchemixRatio(8453, ALX_BASE_ALUSDB),
    alchemix: { closed: true },
  },
  // Step 7: Frankencoin's declared liquidation price alone, under a value
  // pane per side; Maple's pool rate.
  {
    id: "frankencoin 0xdc18",
    path: "/ethereum/frankencoin/0xdc189ac81bec4db551a0478334691d71109d9382",
    lwOnly: true,
    panes: "collateral,debt,price",
    family: { kind: "declared" },
    unit: "token",
    valueLine: /^the collateral in [\w.$-]+ and the debt in ZCHF, each on its own axis,$/,
  },
  {
    id: "frankencoin 0x4220 (price moved)",
    path: "/ethereum/frankencoin/0x422050f743582bf753b4d6bf571fa1808a9d70e6",
    lwOnly: true,
    panes: "collateral,debt,price",
    family: { kind: "declared", moved: true },
  },
  {
    id: "maple 0xc4ec",
    path: "/ethereum/maple/0xc4ec216635491a6d08cfe4537ed4dd767212d8c1",
    lwOnly: true,
    family: { kind: "pool" },
    unit: "token",
    valueLine: /^the pool claim's value in USDC$/,
  },
  {
    id: "pwn 0xb2d3 (liquidated)",
    path: "/ethereum/pwn/0xb2d3fc2bbda9a71c65b69ccf39d7052c26a90d13?loan=37",
    lwOnly: true,
    panes: "collateral,debt",
  },
  // Step 7: each vault kind's share price.
  {
    id: "aave sgho holder 0x1676",
    path: "/ethereum/aave-v3/vaults/0xe1753f2e00940cc31213dd92013cf019dfe4ca1d/0x1676d23711186076fa74aa53511dda750a1f0d9a",
    lwOnly: true,
    unit: "token",
    valueLine: /^the claim's value in GHO$/,
    family: { kind: "vault" },
    changes: { day: 20697, name: "Target rate", from: "4.25%", to: "4.50%", block: 25883272 },
  },
  {
    id: "aave umbrella stkwaEthUSDC holder 0x5a2a",
    path: "/ethereum/aave-v3/vaults/0x6bf183243fdd1e306ad2c4450bc7dcf6f0bf8aa6/0x5a2a98d3c9720734c2fca8d5ec808b073c047ccd",
    // Its rows hold "View on chart" in their ⋮.
    phoneMenu: true,
    lwOnly: true,
    family: { kind: "vault" },
  },
  {
    id: "aave stata waEthUSDC holder 0xab67",
    path: "/ethereum/aave-v3/vaults/0xd4fa2d31b7968e448877f69a96de69f5de8cd23e/0xab6752ad54f05fb40c7eccee4fb11a78a322e34b",
    lwOnly: true,
    family: { kind: "vault" },
  },
  {
    id: "yearn vault holder 0xb634",
    path: "/ethereum/yearn/vaults/0x310b7ea7475a0b449cfd73be81522f1b88efafaa/0xb634316e06cc0b358437cbadd4dc94f1d3a92b3b",
    lwOnly: true,
    family: { kind: "vault" },
  },
  {
    id: "morpho-base vault holder 0x3d88",
    path: "/base/morpho/vaults/0xbeefe94c8ad530842bfe7d8b397938ffc1cb83b2/0x3d8863a416f3091766bfea41d3d7008236a0dd1e",
    lwOnly: true,
    // The vault's first SetFee: created with no fee.
    changes: { day: 20614, name: "Performance fee", from: "0.00%", to: "5.00%", block: 47141158 },
    family: { kind: "vault" },
  },
  // A one-day life (every event on one day, open): the price pane alone
  // (`flowsLife`). WETH 2119…8639 opened on 26 Mar 2026 and has not been
  // touched since; the first pick, 9356…7603, took a second day on 31 Oct 2026.
  {
    id: "liquity-v2 WETH Trove (one day)",
    path: "/ethereum/liquity-v2/trove/WETH/21197217391588317730813735766654514664854980116416416178819252949513941768639",
    lwOnly: true,
    priceOnly: true,
    panes: "price",
  },
  {
    id: "liquity-v2 WETH Trove",
    path: "/ethereum/liquity-v2/trove/WETH/102247037494986730506041632222868001124387697185626929998095238518734059870154",
    answer: "/api/liquity-v2/prices/daily",
    trove: "live",
    unit: "USD",
    panes: "value,price",
    pace: "WETH",
  },
  {
    id: "liquity-v2 WETH Trove (redeemed)",
    path: "/ethereum/liquity-v2/trove/WETH/22412517865912344610666591322850826630726594253808037974356128721405243892759",
    answer: "/api/liquity-v2/prices/daily",
    trove: "redeemed",
    panes: "value,price",
    pace: "WETH",
  },
  {
    id: "liquity-v2 rETH Trove (liquidated)",
    path: "/ethereum/liquity-v2/trove/rETH/19392756892012588507808147823032851071198051944268422940534038614966657095964",
    answer: "/api/liquity-v2/prices/daily",
    trove: "liquidated",
    panes: "value,price",
    pace: "rETH",
  },
  {
    // Listed as closed and once drawn open, its axis to today (ui-jobs 328).
    id: "liquity-v2 WETH Trove (closed)",
    path: "/ethereum/liquity-v2/trove/WETH/82501486677343366959104920060744506403266161051192207755275552075653445398317",
    answer: "/api/liquity-v2/prices/daily",
    trove: "closed",
    panes: "value,price",
    pace: "WETH",
  },
  {
    // Open since 21 Apr 2026, redeemed on 7 Jun and 22 Jun 2026. The second
    // redemption (block 25369599) took the whole debt: an open zombie with no
    // debt, so the card's "Liquidates at" reads none and the level has no
    // point today. (The first pick, wstETH 3686…3822, was closed by its owner
    // on 31 Oct 2026.)
    id: "liquity-v2 wstETH Trove (zombie since June)",
    path: "/ethereum/liquity-v2/trove/wstETH/30556319806772392528245647127405225544579757254255881227628413480340246732914",
    answer: "/api/liquity-v2/prices/daily",
    trove: "live",
    noDebt: true,
    panes: "value,price",
    pace: "wstETH",
  },
  {
    // Open since 2 Nov 2025, never redeemed by 30 Oct 2026, on a branch that
    // was.
    id: "liquity-v2 WETH Trove (never redeemed)",
    path: "/ethereum/liquity-v2/trove/WETH/30404411686890082603025828629969289056413589403947755681351563798146900259572",
    answer: "/api/liquity-v2/prices/daily",
    trove: "live",
    neverRedeemed: true,
    panes: "value,price",
    pace: "WETH",
  },
];

const only = process.env.FIXTURES ? new RegExp(process.env.FIXTURES) : null;
/** The pages whose liquidation button was pressed, and the two /api counts. */
const pressed = new WeakSet();
const OPEN_API_MAX = 30;
/** With the reads in groups of up to 12 blocks (TO-DO-ui-jobs 1161), a press
 *  sends about 5 requests; a fall back to a block at a time would pass 60. */
const PRESS_API_MAX = 10;
/** The answers each fixture's 1280 view read at a block, for its 390 view's
 *  press (lib/saved-block-reads.mjs). */
const savedReads = {};

const DAY = 86_400;
/** A day in the panel's words ("26 Oct '26") as a UTC day number. */
const dayOfWord = (w) => {
  const m = /^(\d{1,2}) (\w{3}) '(\d{2})$/.exec(w.trim());
  if (!m) return null;
  return (
    Date.UTC(2000 + Number(m[3]), "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[2]) / 3, Number(m[1])) / 86_400_000
  );
};
/** The first and last day of a group's dates: "12 – 16 Aug '25", or
 *  "12 Sep – 12 Oct '25" (lib/shared/place-line.ts); null on one day's. */
const daysOfSpan = (w) => {
  const [from, to] = w.split(" – ").map((d) => d.trim());
  if (!to) return null;
  const tail = to.split(" ");
  const parts = from.split(" ");
  return [dayOfWord([...parts, ...tail.slice(parts.length)].join(" ")), dayOfWord(to)];
};
/** The charts stand in a pane beside the timeline on the Trove's page
 *  (components/shared/event-pane.tsx): the steps, a key and a press there
 *  go through the list, which the cursor follows. A one-day life has the price
 *  chart there and no strip. */
const inPane = async (page) => (await page.locator(`${PANE} [data-pane-charts]`).count()) > 0;
/** Beside a pane, the tab that holds the price chart, or Chart with the value
 *  line and the scrubber. A page with no pane shows both. */
const onPrice = async (page) => !(await inPane(page)) || (await openPriceChart(page)) != null;
const onChart = async (page) => !(await inPane(page)) || (await openPaneTab(page, "chart"));
/** The options of the open picker; the asset's name where there is no picker.
 *  A pane's heading names its asset beside the picker as well. */
const listedAssets = async (page) =>
  page.$$eval(
    (await page.locator("button[data-price-picker]").count()) > 0
      ? '[role="listbox"] [data-price-asset]'
      : "[data-price-asset]",
    (bs) => bs.map((b) => b.dataset.priceAsset),
  );
/** Take the strip's cursor to `target` by the keys, beside a pane. The cursor
 *  follows the list: each key waits for the one before it. */
async function keysTo(page, sl, target) {
  await sl.focus();
  await page.keyboard.press("Home");
  const at = (n) =>
    page
      .waitForFunction(
        ([sel, n]) => document.querySelector(sel)?.getAttribute("aria-valuenow") === String(n),
        [PRICE_STRIP, n],
        { timeout: 3000 },
      )
      .then(() => true)
      .catch(() => false);
  let on = await at(0);
  for (let n = 0; on && n < target; ) {
    const by = target - n >= 7 ? 7 : 1;
    await page.keyboard.press(by === 7 ? "PageUp" : "ArrowRight");
    n += by;
    on = await at(n);
  }
  return on;
}
const HELP_DIALOG = '[role="dialog"][aria-label^="How to read the "]';
/** Escape closes the how-to-read, and in the event view that alone. */
async function closeHelp(page) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
}
/** The slider the price chart is read through: the price strip, or the one chart. */
const PRICE_STRIP = `${PRICE_CHART} :is([data-flow-strip-view="price"], [data-flow-strip-view="chart"])`;

/** The price tip's words for a reader: its text (the level's mark carries
 *  "Liquidates at" / "Liquidates below" for a screen reader) and the picker's
 *  name, the series being drawn as a mark alone. */
function headingText(h) {
  const picker = h.querySelector("[data-price-picker]")?.getAttribute("aria-label") ?? "";
  return `${picker} ${h.textContent ?? ""}`;
}
const HEALTH = "Health factor";
/** The health view a fixture opens on: `pg.healthView`, else the Aave
 *  family's health factor, its line at 1 and liquidatable below it. */
const healthView = (pg) =>
  pg?.healthView ?? { label: HEALTH, line: /Liquidates below(, explain)?\s*1\b/, inverse: false };

/** The Aave family's health factor as its cards print it (hfLabelV3). */
function hfLabel(hf) {
  if (hf >= 100) return ">100";
  if (hf < 1) return (Math.floor(hf * 1e4 + 1e-9) / 1e4).toFixed(4);
  return hf < 1.1 ? hf.toFixed(4) : hf.toFixed(2);
}

/** The asset picker as it stands, and the words on the page that say something
 *  is still loading. `redrawn`: drawn again since it was pressed, so its list
 *  went with the old one. */
const pickerNow = (page) =>
  page.evaluate(() => {
    const picker = document.querySelector("button[data-price-picker]");
    const words = [...document.querySelectorAll("[data-pane-none], [role=status], p")]
      .filter((e) => e.checkVisibility())
      .map((e) => e.textContent.trim())
      .filter((w) => /^(loading|reading)\b/i.test(w));
    return {
      open: picker?.getAttribute("aria-expanded") ?? "no picker",
      redrawn: picker != null && !picker.hasAttribute("data-was-pressed"),
      loading: [...new Set(words)],
    };
  });
/** Opens the asset list and reads it. Where it is empty, `why` says how the
 *  page stood at the press and after the wait for the list, what the list held a
 *  second later, and the reads that ended in all that time. */
async function pressedList(page, open) {
  const ended = [];
  const onEnd = (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith("/api/")) ended.push(pathname);
  };
  page.on("requestfinished", onEnd).on("requestfailed", onEnd);
  const pressed = (await pickerNow(page)).loading;
  await open();
  const list = await listedAssets(page);
  let why = "";
  if (list.length === 0) {
    const waited = await pickerNow(page);
    await page.waitForTimeout(1000);
    const later = { ...(await pickerNow(page)), list: await listedAssets(page) };
    why = `; loading at the press: ${JSON.stringify(pressed)}; after the wait: ${JSON.stringify(waited)}; a second later: ${JSON.stringify(later)}; reads that ended meanwhile: ${ended.join(" ") || "none"}`;
  }
  page.off("requestfinished", onEnd).off("requestfailed", onEnd);
  return { list, why };
}
/** Beside a pane the liquidation prices are read once the reader asks: the
 *  chart opens on an asset's price with the toggle asking and no level drawn;
 *  the press keeps the asset. Each asset then has the toggle where its level is
 *  drawn, and the words "No … to show" only where none is. Some asset has a
 *  level, unless the fixture says none has (`noLevel`). Ends on the health
 *  view. False where the page has no such toggle. */
async function askLevels(page, tag, pg) {
  await onPrice(page);
  const label = healthView(pg).label;
  const picker = page.locator("button[data-price-picker]");
  const open = async () => {
    if ((await picker.count()) === 0) return;
    await picker.evaluate((e) => e.setAttribute("data-was-pressed", ""));
    await picker.click();
    await page.waitForSelector('[role="listbox"] [data-price-asset]', { timeout: 5000 }).catch(() => {});
  };
  const read = () =>
    page.evaluate((pane) => {
      const lines = document.querySelector(`${pane} [data-price-lines]`);
      const toggle = lines?.querySelector("[data-flow-level-toggle]");
      return {
        asset: lines?.querySelector("span[data-price-asset]")?.getAttribute("data-price-asset") ?? null,
        toggle: toggle?.getAttribute("data-flow-level-toggle") ?? null,
        pressed: toggle?.getAttribute("aria-pressed") ?? null,
        none: lines?.querySelector("[data-flow-level-none]") != null,
        days: [...document.querySelectorAll(`${pane} [data-liq-level]`)].reduce(
          (n, l) => n + (l.getAttribute("data-liq-days") ?? "").split(",").filter(Boolean).length,
          0,
        ),
      };
    }, PANE);
  const { list: listedBefore, why } = await pressedList(page, open);
  if ((await picker.count()) > 0) await page.keyboard.press("Escape");
  const before = await read();
  if (
    !check(
      `${tag}: the chart opens on an asset's price, its liquidation price unread until asked`,
      before.toggle === "ask" &&
        before.pressed === "false" &&
        !before.none &&
        before.days === 0 &&
        listedBefore.length > 0 &&
        before.asset != null &&
        !listedBefore.includes(label),
      `${JSON.stringify(before)}, listed ${listedBefore.join(",")}${why}`,
    )
  )
    return false;
  pressed.add(page);
  await page.locator(`${PANE} [data-flow-level-toggle="ask"]`).click();
  await page
    .waitForSelector(`${PANE} [data-flow-level-toggle="on"], ${PANE} [data-flow-level-none]`, { timeout: 120000 })
    .catch(() => {});
  await page.waitForTimeout(500);
  const after = await read();
  check(
    `${tag}: pressed, the reads end in the level or in words, on the same asset`,
    after.asset === before.asset && (after.toggle === "on" || (after.toggle == null && after.none)),
    JSON.stringify(after),
  );
  await open();
  const listed = await listedAssets(page);
  if ((await picker.count()) > 0) await page.keyboard.press("Escape");
  const states = [];
  for (const sym of new Set(listed.filter((x) => x !== label))) {
    if ((await picker.count()) > 0) {
      await picker.click();
      await page.locator(`[role="listbox"] [data-price-asset="${sym}"]`).first().click();
      await page.waitForTimeout(250);
    }
    states.push(await read());
  }
  const wrong = states.filter((s) => (s.toggle != null) !== s.days > 0 || (s.none && s.days > 0));
  const drawn = states.filter((s) => s.toggle === "on" && s.days > 0);
  check(
    `${tag}: each asset has the toggle where its level is drawn, and words only where none is`,
    states.length > 0 && wrong.length === 0,
    states.map((s) => `${s.asset} ${s.toggle ?? (s.none ? "words" : "nothing")} ${s.days}`).join(", "),
  );
  check(
    pg.noLevel
      ? `${tag}: no asset has a level, and the press says so`
      : `${tag}: at least one asset has its level once asked`,
    pg.noLevel ? drawn.length === 0 && after.none : drawn.length > 0,
    drawn.map((s) => s.asset).join(", ") || "none",
  );
  if (!check(`${tag}: once asked, the picker lists ${label}`, listed.includes(label), listed.join(","))) return false;
  // The toggle hides and shows a level that is drawn: the first asset's, or
  // the health factor's line at 1 where no asset has one.
  await picker.click();
  await page
    .locator(`[role="listbox"] [data-price-asset="${drawn[0]?.asset ?? label}"]`)
    .first()
    .click();
  await page.waitForTimeout(250);
  await checkLevelToggle(page, tag, pg);
  await picker.click();
  await page.locator(`[role="listbox"] [data-price-asset="${label}"]`).click();
  await page.waitForTimeout(500);
  return true;
}

/** Beside a pane an Alchemist's threshold is read once the reader asks: the
 *  chart opens on the share price with the button and its words. The press
 *  gives the LTV, which the checks after it read. */
async function askThreshold(page, tag, pg) {
  await onPrice(page);
  const ask = page.locator(`${PANE} [data-flow-level-toggle="ask"]`);
  await ask.waitFor({ timeout: 30000 }).catch(() => {});
  const waits = await page.$eval(`${PANE} [data-flow-level-waits]`, (e) => e.textContent ?? "").catch(() => "");
  if (!check(`${tag}: the threshold waits for its button, and says so`, waits.length > 0, waits || "no button")) return;
  pressed.add(page);
  await ask.click();
  await page
    .waitForSelector(`${PANE} [data-flow-level-toggle="on"], ${PANE} [data-flow-level-none]`, { timeout: 120000 })
    .catch(() => {});
  await page.locator("button[data-price-picker]").click();
  await page.locator(`[role="listbox"] [data-price-asset="${pg.ratio.label}"]`).click();
  await page.waitForTimeout(500);
}

/** The health view on an Aave V3 page (ruling 7): listed first and shown
 *  first; its line is 1; each point it draws rests on a block of one of the
 *  account's events; today's figure is the card's health factor; where the
 *  card states "Liquidates at", that asset's level today is the card's. */
async function checkHealth(page, tag, pg, listedAll) {
  await onPrice(page);
  const hv = healthView(pg);
  const name = hv.label === HEALTH ? "the health factor" : `"${hv.label}"`;
  check(`${tag}: the picker lists ${name} first`, listedAll[0] === hv.label, listedAll.join(","));
  const pane = await inPane(page);
  if ((await page.locator(`${FLOWS} [data-flow-chart-engine=lw]`).count()) > 0) await checkHealthDotted(page, tag);
  // The tip names its series by its mark: the picker's accessible name. Beside
  // a pane the heading does, and the line's value is its label on the scale.
  const heading = await page
    .$eval(pane ? `${PANE} [data-price-lines]` : "[data-price-heading]", headingText)
    .catch(() => "");
  const line = await page.$eval(`${PANE} [data-liq-readout]`, (e) => e.textContent?.trim() ?? "").catch(() => "");
  const opens = pane ? "asked for, the chart shows" : "the chart opens on";
  // A life that ends closed (`endsClosed`) owes nothing on its close day,
  // where the cursor opens: the tip says so.
  check(
    pg.endsClosed
      ? `${tag}: ${opens} ${name}, on a close day with no debt`
      : `${tag}: ${opens} ${name}, its line at ${hv.inverse ? "100%" : "1"}`,
    heading.includes(hv.label) &&
      (pg.endsClosed
        ? heading.includes("No health factor")
        : pane
          ? (hv.inverse ? /^100(\.0+)?%?$/ : /^1(\.0+)?$/).test(line)
          : hv.line.test(heading)),
    pane ? `${heading}; line ${line || "none"}` : heading,
  );
  const u = new URL(`${BASE}${pg.path}`);
  const wallet = u.pathname.split("/").pop();
  const tl = await hostFetch(
    `${BASE}${pg.timeline ?? `/api/aave-v3/timeline?wallet=${wallet}&market=${u.searchParams.get("market")}&limit=1000`}`,
  ).then((r) => r.json());
  const blocks = new Set((tl.events ?? []).map((e) => e.blockNumber));
  // A factor read at a protocol change's block (ui-jobs 328 step 8) is a
  // point's block too.
  for (const b of await page.$$eval(`${FLOWS} [data-flow-change]`, (ms) =>
    ms.flatMap((m) => (m.getAttribute("data-flow-change-blocks") ?? "").split(",").filter(Boolean).map(Number)),
  ))
    blocks.add(b);
  const sl = page.locator(PRICE_STRIP).first();
  await sl.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(200);
  const max = Number(await sl.getAttribute("aria-valuemax"));
  const read = () =>
    page.$eval("[data-price-readout]", (e) => ({
      block: e.getAttribute("data-price-block"),
      text: e.textContent ?? "",
      none: e.hasAttribute("data-price-none"),
    }));
  const end = await read();
  // The card's health factor: the headline's figure.
  // Beside a pane it is the overview's.
  const cardText = await page
    .$eval(
      pane
        ? `[data-first-view-figure="Health factor"]${OVERVIEW_ONLY} > :last-child`
        : '[data-card-head="health-factor"]',
      (h) => h.textContent ?? "",
    )
    .catch(() => "");
  const card = cardText.match(/\d+\.\d+/g)?.pop() ?? null;
  // An overview that states the line's share (`inverse`, `lineShare`) or the
  // credit remaining (`creditShare`) has no health factor.
  if (pane && !pg.endsClosed && !hv.inverse && !pg.lineShare && !pg.creditShare)
    check(`${tag}: the overview states the health factor`, card != null, cardText || "none");
  // The chart prints four places under 1.1; a card that prints two (Moonwell)
  // agrees at its places.
  const places = card?.split(".")[1]?.length ?? 0;
  if (card)
    check(
      `${tag}: today's health factor is the card's`,
      end.block === "" && (end.text.trim() === card || Number(end.text).toFixed(places) === card),
      `chart ${end.text} (block ${end.block}), card ${card}`,
    );
  // Where the card prints no health factor (Compound V3's and V2's state the
  // line's share), today's figure against the card's chain read.
  if (pg.hf && !card) {
    const body = await hostFetch(`${BASE}${pg.hf.url}`).then((r) => r.json());
    const row = pg.hf.market ? (body.positions ?? []).find((x) => x.market === pg.hf.market) : body;
    const want = row?.[pg.hf.field];
    // A Comet's view prints the share of the liquidation point ("61.5%"):
    // compared as the health factor it is the inverse of, at the same
    // tolerance.
    const pctRead = Number(end.text.match(/(\d+(?:\.\d+)?)%/)?.[1] ?? NaN);
    const got = hv.inverse ? 100 / pctRead : Number(end.text);
    check(
      `${tag}: today's ${hv.inverse ? `${hv.label} is the inverse of` : "health factor is"} the card's read (${pg.hf.field})`,
      end.block === "" && want > 0 && Math.abs(got - want) <= 0.005 * want + 0.006,
      `chart ${end.text} (block ${end.block}), read ${want}`,
    );
  }
  const bad = [];
  for (const target of [Math.floor(max / 2), Math.max(0, max - 1)]) {
    if (pane) {
      if (!(await keysTo(page, sl, target))) bad.push(`stop ${target} not reached`);
    } else {
      await page.keyboard.press("Home");
      for (let i = 0; i < Math.floor(target / 4); i++) await page.keyboard.press("PageUp");
      for (let i = 0; i < target % 4; i++) await page.keyboard.press("ArrowRight");
    }
    await page.waitForTimeout(150);
    const r = await read();
    if (!r.none && r.block !== "" && !blocks.has(Number(r.block))) bad.push(`${r.block}`);
  }
  check(`${tag}: each health point rests on an event's or a change's block`, bad.length === 0, bad.join(","));
  const liqAt = pane
    ? `[data-first-view-figure="Liquidates at"]${OVERVIEW_ONLY} > :last-child`
    : '[data-panel-row="liquidates-at"] dd';
  const liq = await page.$eval(liqAt, (d) => d.textContent?.trim() ?? "").catch(() => null);
  const liqSym = await page
    .$eval(
      `${liqAt} [data-token-symbol], ${liqAt} img`,
      (i) => i.getAttribute("data-token-symbol") ?? i.getAttribute("alt"),
    )
    .catch(() => null);
  if (pane && /\d/.test(liq ?? "")) check(`${tag}: the overview's "Liquidates at" names its asset`, !!liqSym, liq);
  if (liq && liqSym) {
    const picker = page.locator("button[data-price-picker]");
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${liqSym}"]`).click();
    await sl.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(200);
    const v = await page.$eval("[data-liq-readout]", (e) => Number(e.getAttribute("data-liq-value"))).catch(() => null);
    // A level more than ten times under the day's price (a dust debt's) is
    // not drawn (ruling 15): then the chart has none where the card states one.
    const price = await page
      .$eval("[data-price-readout]", (e) => Number((e.textContent ?? "").replace(/[^\d.]/g, "")))
      .catch(() => null);
    const cardV = Number(
      liq
        .replace(/^[^$\d]*\$?/, "")
        .replace(/[^\d.KMB]/g, "")
        .replace(/K$/, "e3")
        .replace(/M$/, "e6"),
    );
    const dust = v == null && price != null && cardV > 0 && cardV < price / 10;
    check(
      `${tag}: ${liqSym}'s level today is the card's "Liquidates at"${dust ? " (a dust debt's: under a tenth of the price, not drawn)" : ""}`,
      dust || (v != null && liq.endsWith(formatLiquidationPrice(v))),
      `chart ${v} (${v != null ? formatLiquidationPrice(v) : "-"}), card ${liq}, price ${price}`,
    );
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${hv.label}"]`).click();
  }
}

/** The words state the price `v`: their first figure, in cents, whole or in K
 *  as the family prints it, is `v` to half its last place. */
const statesPrice = (text, v) => {
  const m = text.replace(/,/g, "").match(/(\d+(?:\.(\d+))?)(K?)/);
  if (!m || v == null) return false;
  const k = m[3] ? 1000 : 1;
  return Math.abs(v - Number(m[1]) * k) <= (0.5 * k) / 10 ** (m[2]?.length ?? 0) + 1e-9;
};

/** The health view has landed: the heading's picker names it. */
async function waitForHealth(page, label = HEALTH) {
  await page
    .waitForFunction(
      (h) =>
        document
          .querySelector(":is([data-price-heading], [data-event-pane]) [data-price-picker]")
          ?.getAttribute("aria-label")
          ?.includes(h),
      label,
      { timeout: 120000 },
    )
    .catch(() => {});
  await page.waitForTimeout(500);
}

/** The view in the card's terms (MakerDAO's collateral ratio against its
 *  minimum, Fluid's position ratio against its threshold; ui-jobs 328 step
 *  5): listed and shown first, its line on the card's side; on an open
 *  position today's ratio, line and level are the card's; Maker's line on
 *  the first day with a ratio is the ilk read's mat at that day's block,
 *  Fluid's the threshold in force there (`firstLine`, else today's) and
 *  steps where governance changed it (`steps`); no day is dotted; the
 *  how-to-read names the source. */
async function checkRatio(page, tag, pg) {
  await onPrice(page);
  const r = pg.ratio;
  const name = /^[A-Z]{2,}$/.test(r.label) ? r.label : r.label.toLowerCase();
  // Beside a pane the readouts are labels on the chart's scale, the line over
  // the chart names the view and its line, and the overview states the card's
  // figures.
  const pane = await inPane(page);
  const box = pane ? PRICE_CHART : "[data-price-heading]";
  const names = pane ? `${PANE} [data-price-lines]` : "[data-price-heading]";
  const figure = (label) => `[data-first-view-figure="${label}"]${OVERVIEW_ONLY} > :last-child`;
  const overview = (label) => page.$eval(figure(label), (d) => d.textContent?.trim() ?? "").catch(() => null);
  const pct = (t) => Number((t ?? "").match(/(\d+(?:\.\d+)?)%/)?.[1] ?? NaN);
  const picker = page.locator("button[data-price-picker]");
  await picker.click();
  await page.waitForSelector('[role="listbox"] [data-price-asset]', { timeout: 5000 }).catch(() => {});
  const listed = await listedAssets(page);
  await page.keyboard.press("Escape");
  check(`${tag}: the picker lists the ${name} first`, listed[0] === r.label, listed.join(","));
  const heading = await page.$eval(names, headingText).catch(() => "");
  check(`${tag}: the chart opens on the ${name}`, heading.includes(r.label), heading);
  const toggle = page.locator("[data-flow-level-toggle]");
  // Where the line waits on the button ("ask"), its reads start on the press:
  // the level is read once they land, and a line that never lands fails here
  // rather than handing the checks below an unread level. A second press, on
  // the "off" the reads can land as, only shows the line: its reads are done.
  const asks = (await toggle.getAttribute("data-flow-level-toggle")) === "ask";
  if (asks) pressed.add(page);
  if (asks || (await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  if (asks) {
    const landed = await page
      .waitForSelector('[data-flow-level-toggle="on"], [data-flow-level-toggle="off"], [data-flow-level-none]', {
        timeout: 120000,
      })
      .then(() => true)
      .catch(() => false);
    if (!check(`${tag}: the liquidation line's reads land within 120 s of its button`, landed)) return;
    if ((await toggle.getAttribute("data-flow-level-toggle").catch(() => null)) === "off") await toggle.click();
  }
  await page.waitForTimeout(150);
  const sl = page.locator(PRICE_STRIP).first();
  const tipNow = () =>
    page.$eval(box, (h) => {
      const ro = h.querySelector("[data-price-readout]");
      const lv = h.querySelector("[data-liq-readout]");
      const wv = h.querySelector("[data-warn-readout]");
      return {
        text: ro?.textContent ?? "",
        none: ro?.hasAttribute("data-price-none") ?? true,
        block: ro?.getAttribute("data-price-block") ?? "",
        price: Number((ro?.textContent ?? "").replace(/[^\d.]/g, "")),
        line: lv ? Number(lv.getAttribute("data-liq-value")) : null,
        warn: wv ? Number(wv.getAttribute("data-warn-value")) : null,
      };
    });
  const readAt = async (key) => {
    if (pane && key === "Home") check(`${tag}: Home takes the cursor to the first day`, await keysTo(page, sl, 0));
    else {
      await sl.focus();
      await page.keyboard.press(key);
      await page.waitForTimeout(pane ? 700 : 250);
    }
    return tipNow();
  };
  const end = await readAt("End");
  // Beside a pane the card's figure is the overview's: the ratio, or on a
  // family with `paneHealth` the health factor, which an ended life has not.
  const ended = r.paneHealth && pane && (await page.locator("[data-first-view-outcome]").count()) > 0;
  const head = pane
    ? r.paneHealth
      ? ended
        ? null
        : ((await overview("Health factor")) ?? "")
      : await overview(r.label)
    : r.headRow
      ? await page.$eval(`[data-panel-row="${r.headRow}"] dd`, (d) => d.textContent ?? "").catch(() => null)
      : await page.$eval(`[data-card-head="${r.head}"]`, (h) => h.textContent ?? "").catch(() => null);
  // Alchemix's overview states the fall to its threshold (`paneDrop`), which
  // places the line to the figures' rounding; with none stated, or none left,
  // it places no line.
  const fall = pane && r.paneDrop ? await overview(r.paneDrop) : null;
  const paneDrop = pct(fall) > 0 ? fall : null;
  const placed = !(pane && r.paneDrop) || paneDrop != null;
  // A closed Alchemist position's LTV row reads "—".
  const open = head != null && (!r.headRow || /%/.test(head));
  if (open && !placed)
    console.log(`SKIP  ${tag}: no drop to liquidation stated (${fall ?? "none"}), threshold and drop not checked`);
  if (open && pane && r.paneHealth) {
    // The overview states the health factor, the line over the ratio, and
    // names the line in its glance's tip.
    const hf = Number(head.match(/\d+(?:\.\d+)?/)?.[0] ?? NaN);
    check(
      `${tag}: today's ${name} is the line over the overview's health factor`,
      end.block === "" && !end.none && end.line != null && Math.abs((end.line * 100) / pct(end.text) - hf) <= 0.02 * hf,
      `chart ${end.text}, line ${end.line}, overview ${head}`,
    );
    const glance = await page
      .locator("[data-reveal-tip] > .sr-only", { hasText: "At a glance." })
      .first()
      .textContent({ timeout: 3000 })
      .catch(() => "");
    check(
      `${tag}: today's line is the overview's LLTV`,
      end.line != null && Math.abs(end.line * 100 - pct(glance)) < 0.05,
      `chart ${end.line}, overview ${glance}`,
    );
  } else if (open) {
    check(
      `${tag}: today's ${name} is the card's`,
      end.block === "" && !end.none && pct(end.text) === pct(head),
      `chart ${end.text}, card ${head}`,
    );
    // A stat's tip, from the first of `ids` the card draws.
    const rowTip = async (ids) => {
      for (const id of ids) {
        const tip = page.locator(`[data-panel-row="${id}"] [data-heading-tip]`).first();
        if ((await tip.count()) === 0) continue;
        try {
          await tip.click({ timeout: 3000 });
          const text = await page.locator('[role="tooltip"]').first().textContent({ timeout: 3000 });
          await page.keyboard.press("Escape");
          return text ?? "";
        } catch {
          return "";
        }
      }
      return "";
    };
    const lineCard = pane
      ? (paneDrop ??
        (await page
          .$$eval(
            "[data-first-view-eyeball], [data-reveal-tip] > .sr-only",
            (es, fluid) =>
              es
                .map((e) => e.textContent ?? "")
                .find((t) => (fluid ? /Past \S+% a liquidation can/ : /minimum, /).test(t)) ?? "",
            !!r.fluid,
          )
          .catch(() => "")))
      : r.lineTipRows
        ? await rowTip(r.lineTipRows)
        : r.lineFromHeadText
          ? (head ?? "")
          : r.lineFromHeadTip
            ? await (async () => {
                try {
                  await page
                    .locator(`[data-card-head="${r.lineRow}"] [data-heading-tip]`)
                    .first()
                    .click({ timeout: 3000 });
                  const text = await page.locator('[role="tooltip"]').first().textContent({ timeout: 3000 });
                  await page.keyboard.press("Escape");
                  return text ?? "";
                } catch {
                  return "";
                }
              })()
            : await page.$eval(`[data-panel-row="${r.lineRow}"] dd`, (d) => d.textContent ?? "").catch(() => "");
    const cardLine =
      paneDrop != null
        ? pct(head) / (1 - pct(paneDrop) / 100)
        : pane
          ? Number(lineCard.match(/(?:minimum,|Past) (\d+(?:\.\d+)?)%/)?.[1] ?? NaN)
          : r.linePattern
            ? Number(lineCard.match(r.linePattern)?.[1] ?? NaN)
            : pct(lineCard);
    if (placed)
      check(
        `${tag}: today's line is the card's ${r.lineRow.replace(/-/g, " ")}${r.lineFromHeadTip || r.lineTipRows ? " tip" : r.lineFromHeadText ? " line" : ""}`,
        end.line != null && Math.abs(end.line * 100 - cardLine) < (paneDrop != null ? 0.2 : 0.05),
        `chart ${end.line}, card ${lineCard}`,
      );
    if (r.warnRow) {
      const warnCard = r.warnPattern
        ? await rowTip([r.warnRow])
        : await page.$eval(`[data-panel-row="${r.warnRow}"] dd`, (d) => d.textContent ?? "").catch(() => "");
      const warnLine = r.warnPattern ? Number(warnCard.match(r.warnPattern)?.[1] ?? NaN) : pct(warnCard);
      check(
        `${tag}: today's second line is the card's ${r.warnRow.replace(/-/g, " ")}${r.warnPattern ? " tip" : ""}`,
        end.warn != null && Math.abs(end.warn * 100 - warnLine) < 0.05,
        `chart ${end.warn}, card ${warnCard}`,
      );
    }
  }
  // The first day with a ratio (a life can open on a deposit alone).
  let first = await readAt("Home");
  for (let i = 0; first.none && i < (r.firstWithin ?? 40); i++) {
    await page.keyboard.press("ArrowRight");
    if (pane)
      await page
        .waitForFunction(
          ([sel, n]) => document.querySelector(sel)?.getAttribute("aria-valuenow") === String(n),
          [PRICE_STRIP, i + 1],
          { timeout: 3000 },
        )
        .catch(() => {});
    await page.waitForTimeout(120);
    first = await tipNow();
  }
  check(`${tag}: the ${name} draws from its first days`, !first.none, JSON.stringify(first));
  const words = pane ? "Liquidation line" : `Liquidates ${r.liquidates}`;
  const tip = await page.$eval(names, headingText).catch(() => "");
  check(`${tag}: the line is named "${words}"`, tip.includes(words), tip);
  if (r.warnVerb) {
    const warnWords = `${r.warnVerb} ${r.liquidates}`;
    check(`${tag}: the second line is named "${warnWords}"`, tip.includes(warnWords), tip);
  }
  if (r.ilk && first.block) {
    const body = await hostFetch(`${BASE}/api/chain/makerdao/ilk-at?ilk=${r.ilk}&blocks=${first.block}`).then((x) =>
      x.json(),
    );
    const mat = body?.reads?.[first.block]?.mat;
    check(
      `${tag}: the first day's line is the ilk read's minimum ratio at block ${first.block}`,
      mat > 0 && first.line != null && Math.abs(first.line - mat) < 1e-9,
      `chart ${first.line}, ilk-at ${mat}`,
    );
  }
  if (r.atBlock && first.block) {
    const [url, valueOf] = r.atBlock(first.block);
    const body = await hostFetch(`${BASE}${url}`).then((x) => x.json());
    const want = valueOf(body);
    check(
      `${tag}: the first day's line is the at-block read's at block ${first.block}`,
      want > 0 && first.line != null && Math.abs(first.line - want) < 1e-9,
      `chart ${first.line}, read ${want}`,
    );
  }
  let fluid = null;
  if (r.fluid) {
    const body = await hostFetch(`${BASE}${r.fluid}`).then((x) => x.json());
    fluid = body?.position ?? body;
    const firstLine = r.firstLine ?? fluid?.liquidationThreshold;
    check(
      `${tag}: the line is the threshold in force on the first day (${firstLine}) and today's at the end`,
      fluid?.liquidationThreshold > 0 &&
        first.line === firstLine &&
        (!open || end.line == null || end.line === fluid.liquidationThreshold),
      `first ${first.line}, end ${end.line}, read ${fluid?.liquidationThreshold}`,
    );
  }
  if (r.steps) {
    // The line steps on the day governance changed the threshold: the day
    // before holds the value before, the day itself the value after.
    const pts = await page.$$eval("[data-liq-level]", (ls) =>
      ls.flatMap((l) => {
        const ds = (l.getAttribute("data-liq-days") ?? "").split(",").filter(Boolean).map(Number);
        const vs = (l.getAttribute("data-liq-values") ?? "").split(",").filter(Boolean).map(Number);
        return ds.map((d, i) => [d, vs[i]]);
      }),
    );
    const at = (d) => pts.find((p) => p[0] === d)?.[1];
    for (const [d, before, after] of r.steps)
      check(
        `${tag}: the line steps on day ${d}, ${before} → ${after}`,
        at(d - 1) === before && at(d) === after,
        `day before ${at(d - 1)}, day ${at(d)}`,
      );
  }
  const dotted = await page.$eval("[data-price-line]", (g) => ({
    key: g.getAttribute("data-price-line"),
    dotted: (g.getAttribute("data-price-dotted") ?? "").split(",").filter(Boolean).length,
    dottedDays: (g.getAttribute("data-price-dotted") ?? "").split(",").filter(Boolean).map(Number),
    observed: (g.getAttribute("data-price-observed") ?? "").split(",").filter(Boolean).map(Number),
  }));
  if (r.sparse) {
    // A day before the earliest read is dotted; every day from it is solid.
    const lastDotted = Math.max(-Infinity, ...dotted.dottedDays);
    check(
      `${tag}: only days before the earliest read are dotted`,
      dotted.key === "health" && dotted.observed.length > 0 && lastDotted <= Math.min(...dotted.observed),
      JSON.stringify({ dotted: dotted.dotted, lastDotted, firstObserved: Math.min(...dotted.observed) }),
    );
  } else if (r.held) {
    // A day with an event of the position's is solid; a day between events
    // keeps the last event's price, dotted.
    const carried = await page.$eval("[data-price-line]", (g) =>
      (g.getAttribute("data-price-carried") ?? "").split(",").filter(Boolean).map(Number),
    );
    const span = dotted.observed.length + carried.length;
    check(
      `${tag}: the ${name} is solid on days with events, dotted between`,
      dotted.key === "health" && dotted.observed.length > 0 && (span <= dotted.observed.length || dotted.dotted > 0),
      JSON.stringify({ ...dotted, observed: dotted.observed.length, carried: carried.length }),
    );
  } else
    check(
      `${tag}: no day of the ${name} is drawn dotted`,
      dotted.key === "health" && dotted.dotted === 0,
      JSON.stringify(dotted),
    );
  if (r.endDay != null) {
    const days = await page.$$eval("[data-liq-level]", (ls) =>
      ls.flatMap((l) => (l.getAttribute("data-liq-days") ?? "").split(",").filter(Boolean).map(Number)),
    );
    check(
      `${tag}: the line ends the day before the position's last event left no debt`,
      days.length > 0 && Math.max(...days) === r.endDay,
      `last ${Math.max(...days)}, want ${r.endDay}`,
    );
  }
  // The collateral's level: drawn, and today the card's; none where the card
  // states no liquidation price (Dolomite).
  const coll = listed.find((x) => x !== r.label);
  if (r.noLevel) {
    if (coll) {
      await picker.click();
      await page.locator(`[role="listbox"] [data-price-asset="${coll}"]`).first().click();
      await page.waitForTimeout(250);
      const lv = await page.evaluate(() => ({
        toggle: document.querySelector("[data-flow-level-toggle]") != null,
        lines: document.querySelectorAll("[data-liq-level]").length,
      }));
      check(
        `${tag}: ${coll} draws no level (the card states no liquidation price)`,
        !lv.toggle && lv.lines === 0,
        JSON.stringify(lv),
      );
    }
  } else {
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${coll}"]`).first().click();
    const lv = await readAt("End");
    const days = await page.$$eval("[data-liq-level]", (ls) =>
      ls.reduce((n, l) => n + (l.getAttribute("data-liq-days") ?? "").split(",").filter(Boolean).length, 0),
    );
    check(`${tag}: ${coll} draws its level`, days > 0, `${days} days`);
    if (open && r.levelRow) {
      const liq = pane
        ? ((await overview("Liquidates at")) ?? "")
        : await page.$eval(`[data-panel-row="${r.levelRow}"] dd`, (d) => d.textContent?.trim() ?? "").catch(() => "");
      check(
        `${tag}: ${coll}'s level today is the card's "Liquidates at"`,
        statesPrice(liq, lv.line),
        `chart ${lv.line}, card ${liq}`,
      );
    }
    if (open && r.warnLevelRow) {
      const at = await page
        .$eval(`[data-panel-row="${r.warnLevelRow}"] dd`, (d) => d.textContent?.trim() ?? "")
        .catch(() => "");
      check(
        `${tag}: ${coll}'s second level today is the card's "${r.warnLevelRow.replace(/-/g, " ")}"`,
        lv.warn != null && at.includes(formatLiquidationPrice(lv.warn)),
        `chart ${lv.warn}, card ${at}`,
      );
    }
    if (open && r.dropRow && placed) {
      const drop = await page
        .$eval(
          pane ? figure(r.paneDrop ?? "Liquidates on a drop of") : `[data-panel-row="${r.dropRow}"] dd`,
          (d) => d.textContent ?? "",
        )
        .catch(() => "");
      const share = pct(drop) / 100;
      check(
        `${tag}: ${coll}'s level today is the price the card's "Liquidates on a drop of" names`,
        lv.line != null && lv.price > 0 && Math.abs(1 - lv.line / lv.price - share) <= 0.006,
        `level ${lv.line}, price ${lv.price}, card ${drop}`,
      );
    }
    if (open && fluid?.liqPriceDebtPerCol > 0)
      check(
        `${tag}: ${coll}'s level today is the card's read (liqPriceDebtPerCol)`,
        lv.line != null && Math.abs(lv.line - fluid.liqPriceDebtPerCol) <= 0.005 * fluid.liqPriceDebtPerCol,
        `chart ${lv.line}, read ${fluid.liqPriceDebtPerCol}`,
      );
  }
  await picker.click();
  await page.locator(`[role="listbox"] [data-price-asset="${r.label}"]`).click();
  await page.waitForTimeout(250);
  const help = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the ${name}'s source and line`,
    help.includes(`The ${name}`) &&
      r.help.every((w) => help.includes(w)) &&
      (r.helpNot ?? []).every((w) => !help.includes(w)),
    help,
  );
}

/** LlamaLend (ui-jobs 328 step 6): the chart opens on the card's Health, its
 *  line at 0, today's figure the card's; the collateral's band is drawn as
 *  runs that step only on days with events (or worked days), today's edges
 *  the card's Bands and the live read's pUp and pDown; at today the tip says
 *  where the price stands against the band; a closed life's band ends by its
 *  last event; the band's drawn rectangles sit where the time and price
 *  scales place its edges, at All, zoomed and panned; the how-to-read names
 *  the sources. */
async function checkBand(page, tag, pg, width) {
  await onPrice(page);
  const want = pg.band;
  const u = new URL(`${BASE}${pg.path}`);
  const [, , , controller, user] = u.pathname.split("/");
  const picker = page.locator("button[data-price-picker]");
  // Beside a pane the health and the bands are read once the reader asks, and
  // the bands' edges at a day are the drawn runs': there is no tip.
  const pane = await inPane(page);
  if (pane) {
    const ask = page.locator(`${PANE} [data-flow-level-toggle="ask"]`);
    if ((await ask.count()) > 0) {
      check(
        `${tag}: no band is drawn until the reader asks`,
        (await page.locator("[data-band-run]").count()) === 0 && /bands/i.test((await ask.textContent()) ?? ""),
      );
      pressed.add(page);
      await ask.click();
    }
    await page.waitForSelector(`${PANE} [data-flow-band-name]`, { timeout: 120000 }).catch(() => {});
    check(
      `${tag}: the chart's heading names the bands it draws`,
      (await page.locator(`${PANE} [data-flow-band-name]`).count()) === 1 &&
        (await page.locator(`${PANE} [data-flow-level-none]`).count()) === 0,
    );
  }
  await picker.click();
  await page.waitForSelector('[role="listbox"] [data-price-asset]', { timeout: 5000 }).catch(() => {});
  const listed = await page.$$eval("[data-price-asset]", (bs) => bs.map((b) => b.dataset.priceAsset));
  await page.keyboard.press("Escape");
  check(
    `${tag}: the picker lists Health first, then ${want.asset}`,
    listed[0] === "Health" && listed.includes(want.asset),
    listed.join(","),
  );
  const sl = page.locator(PRICE_STRIP).first();
  const tip = () =>
    page.$eval(pane ? PANE : "[data-price-heading]", (h) => {
      const ro = h.querySelector("[data-price-readout]");
      const bv = h.querySelector("[data-band-readout]");
      return {
        text: ro?.textContent ?? "",
        none: ro?.hasAttribute("data-price-none") ?? true,
        block: ro?.getAttribute("data-price-block") ?? "",
        day: Number(ro?.getAttribute("data-price-day")),
        price: Number((ro?.textContent ?? "").replace(/[^\d.]/g, "")),
        place: h.querySelector("[data-band-place]")?.getAttribute("data-band-place") ?? null,
        placeText: h.querySelector("[data-band-place]")?.textContent ?? "",
        hi: bv ? Number(bv.getAttribute("data-band-hi")) : null,
        lo: bv ? Number(bv.getAttribute("data-band-lo")) : null,
        bandBlock: bv?.getAttribute("data-band-block") ?? null,
        heading: h.textContent ?? "",
      };
    });
  const at = async (key) => {
    await sl.focus();
    await page.keyboard.press(key);
    // Beside a pane the cursor follows the list there.
    if (pane) await settledDate(page);
    else await page.waitForTimeout(250);
    return tip();
  };
  const pct = (t) =>
    Number(
      (t ?? "")
        .replace(/−/g, "-")
        .match(/-?\d+(?:\.\d+)?(?=%)/g)
        ?.pop() ?? NaN,
    );
  const toggle = page.locator("[data-flow-level-toggle]");
  if ((await toggle.getAttribute("aria-pressed").catch(() => null)) !== "true") await toggle.click().catch(() => {});
  await page.waitForTimeout(150);
  if (pane) {
    await picker.click();
    await page.locator('[role="listbox"] [data-price-asset="Health"]').first().click();
    await page.waitForTimeout(400);
  }
  const end = await at("End");
  const headTip = await page
    .$eval(pane ? `${PANE} [data-price-lines]` : "[data-price-heading]", headingText)
    .catch(() => "");
  const line0 = await page.$eval(`${PANE} [data-liq-readout]`, (e) => e.textContent?.trim() ?? "").catch(() => "");
  // A closed life's last day has no loan, and no line there.
  check(
    `${tag}: ${pane ? "the health chart's" : "the chart opens on Health, its"} line "Liquidates below" at 0`,
    /Health/.test(headTip) &&
      (pane ? want.closed || /^0(\.0+)?%?$/.test(line0) : /Liquidates below(, explain)?\s*0\.00%/.test(headTip)),
    headTip,
  );
  const live = await hostFetch(`${BASE}/api/chain/llamalend/position?controller=${controller}&user=${user}`)
    .then((r) => r.json())
    .catch(() => null);
  const card = await page
    .$eval(
      pane ? `[data-first-view-figure="Health"]${OVERVIEW_ONLY} > :last-child` : '[data-card-head="health"]',
      (h) => h.textContent ?? "",
    )
    .catch(() => null);
  if (!want.closed) {
    check(
      `${tag}: today's health is the card's`,
      card != null && end.block === "" && !end.none && pct(end.text) === pct(card),
      `chart ${end.text}, card ${card}`,
    );
  } else check(`${tag}: a closed life's card states no health`, card == null, card ?? "");
  const tl = await hostFetch(`${BASE}/api/llamalend/timeline?controller=${controller}&user=${user}`)
    .then((r) => r.json())
    .catch(() => null);
  const events = (tl?.events ?? []).filter((e) => e.context?.data?.role !== "liquidator");
  const eventDays = new Set(events.map((e) => Math.floor(e.timestamp / 86_400)));
  const lastEventDay = Math.max(...eventDays);
  // The health rests on event blocks (or today's live read).
  const blocks = new Set(events.map((e) => String(e.blockNumber)));
  const mid = await at("Home");
  check(
    `${tag}: each health point read rests on an event's block`,
    mid.none || mid.block === "" || blocks.has(mid.block),
    mid.block,
  );

  // The collateral and its band.
  await picker.click();
  await page.locator(`[role="listbox"] [data-price-asset="${want.asset}"]`).first().click();
  await page.waitForTimeout(400);
  if ((await toggle.getAttribute("aria-pressed").catch(() => null)) !== "true") await toggle.click().catch(() => {});
  await page.waitForTimeout(150);
  const runs = await page.$$eval("[data-band-run]", (rs) =>
    rs.map((r) => ({
      from: Number(r.getAttribute("data-band-from")),
      to: Number(r.getAttribute("data-band-to")),
      hi: Number(r.getAttribute("data-band-hi")),
      lo: Number(r.getAttribute("data-band-lo")),
      est: r.hasAttribute("data-band-est"),
    })),
  );
  check(
    `${tag}: ${want.asset}'s band is drawn, its top over its bottom`,
    runs.length > 0 && runs.every((r) => r.hi > r.lo && r.lo > 0),
    `${runs.length} runs`,
  );
  const today = Math.floor(Date.now() / 86_400_000);
  const steps = runs.slice(1).filter((r, i) => !(want.closed ? false : r.from === today && i === runs.length - 2));
  const off = steps.filter((r) => !eventDays.has(r.from));
  check(
    `${tag}: the band steps only on days with events`,
    runs.length > 1 && off.length === 0,
    `${runs.length} runs; off ${off.map((r) => r.from).join(",")}`,
  );
  const last = runs.at(-1);
  if (want.closed)
    check(
      `${tag}: a closed life's band ends by its last event's day`,
      last != null && last.to <= lastEventDay,
      `ends ${last?.to}, last event ${lastEventDay}`,
    );
  const lv = await at("End");
  if (pane && last) Object.assign(lv, { hi: last.hi, lo: last.lo, bandBlock: "" });
  if (!want.closed) {
    const pUp = live?.pUp;
    const pDown = live?.pDown;
    check(
      `${tag}: today's band is the live read's pUp and pDown (the base price moves with each block)`,
      lv.bandBlock === "" && pUp > 0 && Math.abs(lv.hi - pUp) <= 1e-6 * pUp && Math.abs(lv.lo - pDown) <= 1e-6 * pDown,
      `chart ${lv.hi} → ${lv.lo} (block ${lv.bandBlock}), read ${pUp} → ${pDown}`,
    );
    const bandsRow = await page
      .$eval(
        pane ? `[data-first-view-figure="Bands"]${OVERVIEW_ONLY} > :last-child` : '[data-panel-row="bands"] dd',
        (d) => d.textContent ?? "",
      )
      .catch(() => "");
    const f = (v) => formatLiquidationPrice(v).replace("$", "");
    check(
      `${tag}: today's band is the card's Bands`,
      lv.hi != null && bandsRow.includes(`${f(lv.hi)} → ${f(lv.lo)}`),
      `chart ${lv.hi != null ? `${f(lv.hi)} → ${f(lv.lo)}` : "-"}, card ${bandsRow}`,
    );
    // The readout prints a rounded price, so within half its last digit of an
    // edge either side's words are right. The fixture's `place` is what it was
    // picked for; a price that has since left it (0x1aa5 sits at its band's
    // top) is noted, and the words are held to the place the page's price
    // gives.
    const half = 0.5 * 10 ** -(String(lv.text).match(/\.(\d+)/)?.[1].length ?? 0);
    const placeAt = (p) => (p < lv.lo ? "below" : p <= lv.hi ? "inside" : null);
    const places = new Set([placeAt(lv.price - half), placeAt(lv.price), placeAt(lv.price + half)]);
    if (!pane && lv.place !== (want.place ?? null))
      console.log(
        `NOTE  ${tag}: today's price is ${lv.place ?? "above the band"}, not ${want.place ?? "above"} as picked`,
      );
    if (!pane)
      check(
        `${tag}: the tip's band words at today (${want.place ?? "above the band: none"})`,
        places.has(lv.place) && (lv.place !== "inside" || /soft liquidation/.test(lv.placeText)),
        `place ${lv.place} "${lv.placeText}", price ${lv.price}, band ${lv.hi} → ${lv.lo}`,
      );
  }
  // The drawn rectangles against the scales' placing, at All, zoomed, panned.
  const drawnVsPlaced = () =>
    page.evaluate((flows) => {
      const box = document.querySelector(`${flows} [data-flow-lw-box]`);
      const hook = document.querySelector(`${flows} [data-flow-band-drawn]`);
      const drawn = (hook?.getAttribute("data-flow-band-drawn") ?? "")
        .split(",")
        .filter(Boolean)
        .map((t) => t.split(":").map(Number));
      const placed = box?.flowBandPlace ? box.flowBandPlace() : [];
      return { drawn, placed };
    }, PRICE_CHART);
  const agree = (d) => {
    if (d.drawn.length === 0) return false;
    return d.drawn.every(([day, x0, x1, yHi, yLo]) => {
      const p = d.placed.find((q) => q.day === day);
      return p && [x0 - p.x0, x1 - p.x1, yHi - p.yHi, yLo - p.yLo].every((v) => Math.abs(v) < 0.6);
    });
  };
  const sig = (d) => d.drawn.map((r) => r.join(":")).join(",");
  await page
    .locator(`${PRICE_CHART} [data-flow-range="All"]`)
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(800);
  const all = await drawnVsPlaced();
  check(
    `${tag}: the band's drawn runs sit where the scales place its edges (All)`,
    agree(all),
    `${all.drawn.length} drawn`,
  );
  const ranges = await page.$$eval(`${PRICE_CHART} [data-flow-range]`, (bs) =>
    bs.map((b) => b.getAttribute("data-flow-range")),
  );
  const zoom = ranges.find((r) => r !== "All");
  if (zoom) {
    await page.locator(`${PRICE_CHART} [data-flow-range="${zoom}"]`).first().click();
    await page.waitForTimeout(900);
    const z = await drawnVsPlaced();
    check(
      `${tag}: zoomed to ${zoom}, the band moves with the scales`,
      agree(z) && sig(z) !== sig(all),
      `${z.drawn.length} drawn`,
    );
    if (width >= 640) {
      const box = page.locator(`${PRICE_CHART} [data-flow-lw-box]`).first();
      await box.evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 160));
      await page.waitForTimeout(300);
      const b = await box.boundingBox();
      await page.mouse.move(b.x + b.width * 0.5, b.y + Math.min(40, b.height / 3));
      for (let i = 0; i < 3; i++) {
        await page.mouse.wheel(-120, 0);
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(900);
      const pz = await drawnVsPlaced();
      check(
        `${tag}: panned, the band moves with the scales`,
        (pz.drawn.length === 0 || agree(pz)) && sig(pz) !== sig(z),
        `${pz.drawn.length} drawn`,
      );
    }
    await page.locator(`${PRICE_CHART} [data-flow-range="All"]`).first().click();
    await page.waitForTimeout(600);
  }
  const help = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the band's and the price's sources`,
    help.includes("soft-liquidation band") && help.includes("Controller.user_prices") && help.includes("oracle price"),
    help,
  );
  await picker.click();
  await page.locator('[role="listbox"] [data-price-asset="Health"]').click();
  await page.waitForTimeout(250);
  const hHelp = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the health's source, its discount and oracle at each read`,
    hHelp.includes("The health") &&
      hHelp.includes("liquidation discount stored on the position") &&
      hHelp.includes("oracle price at that block"),
    hHelp,
  );
}

/** The how-to-read's text: `at` "price", the "?" by the price chart, or
 *  "chart", the events heading's (beside a pane, Chart's, over the bars). */
async function howToRead(page, at) {
  const pane = await inPane(page);
  await (at === "price" ? onPrice : onChart)(page);
  const from = !pane ? "" : at === "price" ? PRICE_CHART : `${PANE} [data-pane-slot="chart"]`;
  await page.locator(`${from} :is([data-flow-help="F7.1"], [data-flow-help="F19.7"]) button`).first().click();
  const help = await page
    .locator(HELP_DIALOG)
    .textContent({ timeout: 5000 })
    .catch(() => "");
  await closeHelp(page);
  return help;
}

/** The protocol's changes on the events row (ruling 10, ui-jobs 328 step 9):
 *  the source's change (`pg.changes`) has a marker on its day, placed where
 *  the chart places that day's close, at All, zoomed and panned; its tip
 *  (hover at 1280, a tap at 390) names it with its values before and after
 *  and its block, inside a receipt; no marker stands outside the life, nor
 *  on the `outside` day; Maker's every fee set in the life is marked as the
 *  ilk's rate log states it (`feeLog`); the "?" names the markers. */
async function checkChanges(page, tag, pg, width) {
  await onChart(page);
  const want = pg.changes;
  // Beside a pane the marks stand on the scrubber's line, which follows the
  // chart's window, and marks closer than MARK_GAP share the strongest one's
  // place (lib/shared/flow-bars.ts).
  const pane = await inPane(page);
  const MARK_GAP = 12;
  const read = () =>
    page.evaluate((FLOWS) => {
      const row = document.querySelector(`${FLOWS} [data-flow-pips]`);
      const w = document.querySelector(`${FLOWS} [data-flow-chart-engine=lw]`);
      return {
        rowW: row?.clientWidth ?? 0,
        life: (row?.getAttribute("data-flow-life") ?? "").split("-").map(Number),
        from: Number(w?.getAttribute("data-flow-lw-from")),
        to: Number(w?.getAttribute("data-flow-lw-to")),
        plotW: Number(w?.getAttribute("data-flow-lw-plot-w") || 0),
        cursorX: Number(w?.getAttribute("data-flow-lw-cursor-x") || NaN),
        markers: [...document.querySelectorAll(`${FLOWS} [data-flow-change]`)].map((m) => ({
          days: (m.getAttribute("data-flow-change-days") ?? "").split(",").map(Number),
          x: Number(m.getAttribute("data-flow-change-x")),
          onLine: m.closest("[data-flow-marks-strip] [data-flow-mark-line]") != null,
          label: m.querySelector("button")?.getAttribute("aria-label") ?? "",
        })),
      };
    }, FLOWS);
  // Where the chart's equal-time axis places a day's close, within a cell; for
  // a shared mark, one of its days, within the gap it is shared over.
  const placed = (st, m) => {
    const span = st.to - st.from;
    if (!(span > 0) || !(st.plotW > 0)) return false;
    const cell = Math.max(3, (st.plotW * 2 * DAY) / span);
    const at = (d) => (((d + 1) * DAY - st.from) / span) * st.plotW;
    return pane ? m.days.some((d) => Math.abs(m.x - at(d)) <= cell + MARK_GAP) : Math.abs(m.x - at(m.days[0])) <= cell;
  };
  const sig = (st) => st.markers.map((m) => `${m.days[0]}:${m.x}`).join(",");
  await page
    .locator(`${FLOWS} [data-flow-range="All"]`)
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(700);
  const all = await read();
  const m = all.markers.find((k) => k.days.includes(want.day));
  if (
    !check(
      `${tag}: a protocol-change marker stands on ${want.day} (${want.name})`,
      !!m,
      all.markers.length + " markers",
    )
  )
    return;
  check(
    `${tag}: every marker sits where the chart places its day's close (All)`,
    all.markers.length > 0 && all.markers.every((k) => placed(all, k)),
    all.markers
      .filter((k) => !placed(all, k))
      .slice(0, 3)
      .map((k) => `${k.days[0]}@${k.x}`)
      .join(" "),
  );
  if (pane) {
    check(
      `${tag}: the markers stand on the scrubber's line of marks, as wide as the chart's plot`,
      all.markers.every((k) => k.onLine) && Math.abs(all.rowW - all.plotW) <= 1,
      `row ${all.rowW}, plot ${all.plotW}`,
    );
    const across = all.markers.toSorted((a, b) => a.days[0] - b.days[0]).map((k) => k.x);
    check(
      `${tag}: along the line the markers run from the oldest day to the newest`,
      across.every((x, i) => i === 0 || x >= across[i - 1]),
      across.join(","),
    );
  }
  const [lifeFrom, lifeTo] = all.life;
  const days = all.markers.flatMap((k) => k.days);
  check(
    `${tag}: no marker stands outside the life (${lifeFrom}–${lifeTo})`,
    lifeFrom > 0 && days.every((d) => d >= lifeFrom && d <= lifeTo),
    days.filter((d) => d < lifeFrom || d > lifeTo).join(","),
  );
  if (want.outside != null)
    check(`${tag}: the change on ${want.outside}, after the life, has no marker`, !days.includes(want.outside));
  if (want.feeLog) {
    const log = await hostFetch(`${BASE}/api/makerdao/ilks/${want.feeLog}/rate-log`).then((r) => r.json());
    const pct = (v) => `${v.toFixed(2)}%`;
    const inLife = log.sets
      .map((x, i) => ({ ...x, prev: log.sets[i - 1] }))
      .filter((x) => {
        const d = Math.floor(x.timestamp / DAY);
        return d >= lifeFrom && d <= lifeTo;
      });
    const labels = all.markers.map((k) => k.label).join(" | ");
    const missing = inLife.filter(
      (x) =>
        !labels.includes(
          `Stability fee ${x.prev ? pct(x.prev.aprPct) : ""}`.trim() +
            (x.prev ? ` → ${pct(x.aprPct)}` : ` set to ${pct(x.aprPct)}`),
        ),
    );
    check(
      `${tag}: each of the ${inLife.length} ${want.feeLog} fee sets in the life is marked as the rate log states it`,
      inLife.length > 0 && missing.length === 0,
      missing
        .slice(0, 3)
        .map((x) => x.block)
        .join(","),
    );
  }
  // The tip: the change's name, its values and its block, in a receipt. A
  // scoped <Prov> wears `.prov-locate-box` in every build; `data-prov-covered`
  // is stamped in development only, so a deployment is read by the class.
  const btn = page.locator(`${FLOWS} [data-flow-change="${m.days[0]}"] button`).first();
  await btn.scrollIntoViewIfNeeded();
  if (width < 640) await btn.tap();
  else await btn.hover();
  await page.waitForTimeout(300);
  const items = await page.$$eval(`${FLOWS} [data-flow-change-tip] [data-flow-change-item]`, (els) =>
    els.map((e) => ({
      day: Number(e.closest("[data-flow-change-day]")?.getAttribute("data-flow-change-day")),
      name: e.getAttribute("data-flow-change-name"),
      from: e.getAttribute("data-flow-change-from"),
      to: e.getAttribute("data-flow-change-to"),
      block: Number(e.getAttribute("data-flow-change-block")),
      text: e.textContent ?? "",
      links: [...e.querySelectorAll("a[data-flow-change-link]")].map((a) => a.getAttribute("href")),
      prov: !!e.querySelector(".prov-locate-box, [data-prov-covered], [data-prov-inspect], [data-prov-pickable]"),
    })),
  );
  const it = items.find((i) => i.day === want.day && i.block === want.block && i.name === want.name);
  check(
    `${tag}: the marker's ${width < 640 ? "tap" : "hover"} names it, before → after: ${want.name} ${want.from || "set"} → ${want.to}`,
    !!it && it.name === want.name && it.from === want.from && it.to === want.to && it.text.includes(want.to),
    it ? JSON.stringify(it) : `${items.length} items`,
  );
  check(`${tag}: the change's figure stands in a receipt, at its block ${want.block}`, !!it?.prov);
  if (want.links)
    check(
      `${tag}: each side's address links to Etherscan`,
      JSON.stringify(it?.links ?? []) === JSON.stringify(want.links),
      JSON.stringify(it?.links ?? []),
    );
  if (width < 640)
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  else await page.mouse.move(2, 2);
  await page.waitForTimeout(200);
  check(`${tag}: the tip closes`, (await page.locator(`${FLOWS} [data-flow-change-tip]`).count()) === 0);
  // Zoomed and panned, the markers move with the chart.
  const ranges = await page.$$eval(`${FLOWS} [data-flow-range]`, (bs) =>
    bs.map((b) => b.getAttribute("data-flow-range")),
  );
  const zoom = ranges.includes("1Y") ? "1Y" : ranges.find((r) => r !== "All");
  if (zoom) {
    // Beside a pane a zoom keeps the cursor in its window: from the last stop
    // the window opens at the life's end, with days before it to pan to.
    if (pane) {
      await page.locator(`${PANE} [data-flow-strip-view="chart"]`).first().press("End");
      await page.waitForTimeout(700);
    }
    await page.locator(`${FLOWS} [data-flow-range="${zoom}"]`).first().click();
    await page.waitForTimeout(900);
    const z = await read();
    const inWindow = z.markers.every((k) => k.x >= 0 && k.x <= z.plotW + 1);
    check(
      `${tag}: zoomed to ${zoom}, the markers move with the chart and stay in its window`,
      sig(z) !== sig(all) && inWindow && z.markers.every((k) => placed(z, k)),
      `${z.markers.length} markers`,
    );
    if (width >= 640) {
      const box = page.locator(`${FLOWS} [data-flow-lw-box]`).first();
      // Beside a pane the chart is on screen, and a scroll moves the cursor.
      if (!pane) await box.evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 160));
      await page.waitForTimeout(300);
      const b = await box.boundingBox();
      await page.mouse.move(b.x + b.width * 0.5, b.y + Math.min(40, b.height / 3));
      for (let i = 0; i < 3; i++) {
        await page.mouse.wheel(-120, 0);
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(900);
      const pz = await read();
      check(
        `${tag}: panned, the markers move with the chart`,
        pz.from !== z.from && (pz.markers.length === 0 || sig(pz) !== sig(z)) && pz.markers.every((k) => placed(pz, k)),
        `${pz.markers.length} markers, window ${z.from}→${pz.from}`,
      );
    }
    await page.locator(`${FLOWS} [data-flow-range="All"]`).first().click();
    await page.waitForTimeout(600);
  }
  const help = await howToRead(page, "chart");
  const named = /^[A-Z][^A-Z]*$/.test(want.name) ? want.name[0].toLowerCase() + want.name.slice(1) : want.name;
  check(
    `${tag}: the events' "?" names the markers and ${named}`,
    help.includes("The pink diamonds") && help.includes(named) && help.includes("a row in the history below"),
    help.slice(0, 400),
  );
}

/** The protocol changes in the event history (ui-jobs 448): every change a
 *  diamond marks has a row there or is stated by a rate note, and nothing
 *  else stands as a row (the timeline root's `data-protocol-change-blocks`
 *  and `data-protocol-change-stated` against the markers' blocks, the drawn
 *  window's rows and the rest alike); each stated change lies inside its
 *  note's stretch, and no opened line is one a note states (ui-jobs 449,
 *  Maker's stability fee and Polaris's primary rate); each drawn row's days
 *  are marked days; opened, each line reads as its marker names it, inside a
 *  receipt; the row wears the sliders, its name says governance set it, and it has
 *  no event number; at 390 its node stands on the spine. A life with no change has no
 *  row. Vault holders and Sky Savings draw their history without the flows
 *  model, so they have no rows (`CHANGE_ROWS_EXEMPT`). */
const CHANGE_ROWS_EXEMPT = /\/vaults\/|\/sky-savings\//;
async function checkChangeRows(page, tag, pg, width) {
  if (CHANGE_ROWS_EXEMPT.test(pg.path)) return;
  await onChart(page);
  await page
    .locator(`${FLOWS} [data-flow-range="All"]`)
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(500);
  const st = await page.evaluate((FLOWS) => {
    const root = document.querySelector("[data-timeline-rows-loaded]");
    return {
      markers: [...document.querySelectorAll(`${FLOWS} [data-flow-change]`)].map((m) => ({
        days: (m.getAttribute("data-flow-change-days") ?? "").split(",").filter(Boolean).map(Number),
        blocks: (m.getAttribute("data-flow-change-blocks") ?? "").split(",").filter(Boolean).map(Number),
        label: m.querySelector("button")?.getAttribute("aria-label") ?? "",
      })),
      placed: (root?.getAttribute("data-protocol-change-blocks") ?? "").split(",").filter(Boolean).map(Number),
      stated: (root?.getAttribute("data-protocol-change-stated") ?? "")
        .split(",")
        .filter(Boolean)
        .map((x) => ({ block: Number(x.slice(0, x.indexOf("@"))), note: x.slice(x.indexOf("@") + 1) })),
      count: Number(root?.getAttribute("data-protocol-changes") ?? 0),
      rows: [...document.querySelectorAll("[data-protocol-change]")].map((r) => ({
        id: r.getAttribute("data-protocol-change"),
        days: (r.getAttribute("data-protocol-change-days") ?? "").split(",").map(Number),
        named: r.querySelector('[aria-label$="set by governance"]') != null,
        numbered: r.querySelector("[data-event-number]") != null,
      })),
    };
  }, FLOWS);
  if (pg.noChanges) {
    check(
      `${tag}: no protocol-change row in a life with no change`,
      st.rows.length === 0 && st.placed.length === 0 && st.stated.length === 0,
      `${st.rows.length} rows`,
    );
    return;
  }
  const marked = [...new Set(st.markers.flatMap((m) => m.blocks))].sort((a, b) => a - b);
  const placed = [...new Set(st.placed)].sort((a, b) => a - b);
  const statedBlocks = new Set(st.stated.map((x) => x.block));
  const accounted = [...new Set([...placed, ...statedBlocks])].sort((a, b) => a - b);
  check(
    `${tag}: every marked change has a history row or a rate note stating it, and nothing else stands as a row (${marked.length} blocks, ${st.count} in rows, ${st.stated.length} stated by notes)`,
    marked.length > 0 && marked.join() === accounted.join(),
    `markers ${marked.slice(0, 6).join(",")} | rows ${placed.slice(0, 6).join(",")} | stated ${[...statedBlocks].slice(0, 6).join(",")}`,
  );
  if (st.stated.length) {
    // A rate note's id ends in its stretch: `…:<from>-<to>`, or `-head` live.
    const outside = st.stated.filter(({ block, note }) => {
      const m = /^rate-step:.*:(\d+)-(\d+|head)$/.exec(note);
      return !m || !(Number(m[1]) < block && (m[2] === "head" || block <= Number(m[2])));
    });
    check(
      `${tag}: each of the ${st.stated.length} changes a note states lies inside that rate note's stretch`,
      outside.length === 0,
      outside
        .slice(0, 3)
        .map((x) => `${x.block}@${x.note}`)
        .join(" "),
    );
  }
  if (!st.rows.length) {
    check(
      `${tag}: a life whose changes every note states draws no change row`,
      st.placed.length === 0 && st.count === 0,
    );
    return;
  }
  const markedDays = new Set(st.markers.flatMap((m) => m.days));
  check(
    `${tag}: each drawn row's days are marked days`,
    st.rows.every((r) => r.days.every((d) => markedDays.has(d))),
    st.rows
      .map((r) => r.days.join("+"))
      .join(" ")
      .slice(0, 200),
  );
  // Beside a pane no row draws a number, so "no event number" holds by the
  // grammar and is stated. Elsewhere (the Base and Arbitrum pages) it is read
  // where the rows draw theirs, else the run ends INCOMPLETE
  // (scripts/verify/lib/row-numbers.mjs).
  const numbers = numberAbsence(await rowCensus(page));
  check(
    numbers.readable
      ? `${tag}: each row's name says governance set it, and it has no event number`
      : `${tag}: each row's name says governance set it`,
    st.rows.every((r) => r.named && (!numbers.readable || !r.numbered)),
    JSON.stringify(st.rows.slice(0, 2)),
  );
  if (!numbers.applicable) console.log(`  info  ${tag}: no event number by the grammar — ${numbers.why}`);
  else if (!numbers.readable) notChecked(`${tag}: the change rows draw no event number`, numbers.why);
  // Open the row holding the fixture's change (else the newest) and read its lines.
  const target = st.rows.find((r) => r.days.includes(pg.changes.day)) ?? st.rows[0];
  if (!target) return;
  const row = page.locator(`[data-protocol-change="${target.id}"]`);
  await row.scrollIntoViewIfNeeded();
  await row.locator("[data-row-control], [role=button]").first().click();
  await page.waitForTimeout(400);
  const items = await row.locator("[data-protocol-change-item]").evaluateAll((els) =>
    els.map((e) => ({
      day: Number(e.closest("[data-protocol-change-day]")?.getAttribute("data-protocol-change-day")),
      words: e.getAttribute("data-protocol-change-words") ?? "",
      text: (e.textContent ?? "").replace(/\s+/g, " "),
      name: e.getAttribute("data-flow-change-name"),
      from: e.getAttribute("data-flow-change-from"),
      to: e.getAttribute("data-flow-change-to"),
      block: Number(e.getAttribute("data-flow-change-block")),
      links: [...e.querySelectorAll("a[data-flow-change-link]")].map((a) => a.getAttribute("href")),
      prov: !!e.querySelector(".prov-locate-box, [data-prov-covered], [data-prov-inspect], [data-prov-pickable]"),
    })),
  );
  const labelOf = (day) => st.markers.find((m) => m.days.includes(day))?.label ?? "";
  const unmatched = items.filter((i) => !labelOf(i.day).includes(i.words) || !i.text.includes(i.to));
  check(
    `${tag}: opened, each of the row's ${items.length} lines reads as its marker names it, on its day`,
    items.length > 0 && unmatched.length === 0,
    unmatched
      .slice(0, 2)
      .map((i) => `${i.day}: ${i.words}`)
      .join(" | "),
  );
  check(`${tag}: each line's figure stands in a receipt`, items.length > 0 && items.every((i) => i.prov));
  const NOTED = new Set(["Stability fee", "Primary rate"]);
  const doubled = items.filter((i) => NOTED.has(i.name) && statedBlocks.has(i.block));
  check(
    `${tag}: no opened line is a change a rate note states`,
    doubled.length === 0,
    doubled
      .slice(0, 2)
      .map((i) => `${i.block}: ${i.words}`)
      .join(" | "),
  );
  if (NOTED.has(pg.changes.name) && statedBlocks.has(pg.changes.block)) {
    check(
      `${tag}: ${pg.changes.name} at block ${pg.changes.block} is stated by a rate note and has no line`,
      !items.some((i) => i.block === pg.changes.block && i.name === pg.changes.name),
    );
  } else if (target.days.includes(pg.changes.day)) {
    const want = pg.changes;
    const it = items.find((i) => i.block === want.block && i.name === want.name);
    check(
      `${tag}: the row states ${want.name} ${want.from || "set"} → ${want.to} on ${want.day}`,
      !!it && it.day === want.day && it.from === want.from && it.to === want.to,
      it ? JSON.stringify(it) : `${items.length} lines`,
    );
    if (want.links)
      check(
        `${tag}: the row's line links each side's address as the tip does`,
        JSON.stringify(it?.links ?? []) === JSON.stringify(want.links),
        JSON.stringify(it?.links ?? []),
      );
  }
  if (width < 640) {
    const node = await row.locator(".spine-cell svg").first().boundingBox();
    check(`${tag}: on the phone the row's node stands on the spine`, !!node && node.width > 0, JSON.stringify(node));
  }
  await row.locator("[data-row-control], [role=button]").first().click();
  await page.waitForTimeout(200);
}

/** MakerDAO's price feed changes (ui-jobs 328 step 8, `feed`): each named
 *  change in the life has a marker whose label reads it, and the how-to-read
 *  names the price feed's diamonds; on a life with none, no feed marker and no
 *  such sentence. */
async function checkFeedChanges(page, tag, pg) {
  const labels = await page.$$eval(`${FLOWS} [data-flow-change] button`, (bs) =>
    bs.map((b) => b.getAttribute("aria-label") ?? ""),
  );
  const all = labels.join(" | ");
  const feedNames = /Price feed|OSM source|Price cap|Target price/;
  const help = await howToRead(page, "price");
  const sentence = "A change to the ilk's price feed, a pink diamond";
  if (pg.feed.none) {
    check(`${tag}: no price feed marker in a life with no feed change`, !feedNames.test(all), all.slice(0, 200));
    check(`${tag}: the how-to-read says nothing of the price feed's diamonds`, !help.includes(sentence));
    return;
  }
  for (const w of pg.feed.words) check(`${tag}: a marker reads "${w}"`, all.includes(w), all.slice(0, 300));
  check(`${tag}: the how-to-read says a feed change reaches the ratio`, help.includes(sentence), help.slice(0, 300));
}

/** A life no protocol change falls in (ui-jobs 328 step 8, `noChanges`):
 *  no marker on the row, and the how-to-read names no change diamonds. */
async function checkNoChanges(page, tag) {
  const n = await page.locator(`${FLOWS} [data-flow-change]`).count();
  check(`${tag}: no protocol-change marker in a life with no change`, n === 0, `${n} markers`);
  const help = await howToRead(page, "chart");
  check(`${tag}: the how-to-read names no change diamonds`, !help.includes("The pink diamonds"), help.slice(0, 200));
}

/** Liquity V1 (ui-jobs 328 step 5): Liquity V2's view, the ETH price with the
 *  Trove's level at 110 %. On an open Trove today's level is the
 *  overview's "Liquidates at"; on a liquidated life the level ends on the liquidation's
 *  day; every level day is debt × 1.1 ÷ coll of a row, so it lies under the
 *  price where the Trove stood above 110 %; the how-to-read names Recovery
 *  Mode as not drawn. */
async function checkV1Level(page, tag, pg) {
  await onPrice(page);
  const toggle = page.locator("[data-flow-level-toggle]");
  if (!check(`${tag}: the ETH price draws the Trove's level`, (await toggle.count()) === 1)) return;
  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  await page.waitForTimeout(150);
  const sl = page.locator(PRICE_STRIP).first();
  await sl.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(250);
  check(`${tag}: End takes the cursor to the last day`, await atLastStop(page, sl));
  const end = await page.$eval(PANE, (p) => {
    const lv = p.querySelector("[data-pane-charts] [data-liq-readout]");
    return {
      line: lv ? Number(lv.getAttribute("data-liq-value")) : null,
      asset: p.querySelector("[data-price-lines] [data-price-asset]")?.getAttribute("data-price-asset"),
    };
  });
  check(`${tag}: the price is ETH's`, end.asset === "ETH", end.asset);
  const days = await page.$$eval("[data-liq-level]", (ls) =>
    ls.flatMap((l) => (l.getAttribute("data-liq-days") ?? "").split(",").filter(Boolean).map(Number)),
  );
  check(`${tag}: the level is drawn`, days.length > 0, `${days.length} days`);
  if (pg.v1 === "open") {
    const card = await page
      .locator(`[data-first-view-figure="Liquidates at"]${OVERVIEW_ONLY}`)
      .evaluateAll((els) => els[0]?.lastElementChild?.textContent ?? "");
    const m = card.replace(/,/g, "").match(/\$(\d+(?:\.(\d+))?)(K?)/);
    const k = m?.[3] ? 1000 : 1;
    const cardV = m ? Number(m[1]) * k : NaN;
    // Half the figure's last printed place.
    const tol = m ? (0.5 * k) / 10 ** (m[2]?.length ?? 0) + 1e-9 : 0;
    check(
      `${tag}: today's level is the overview's "Liquidates at"`,
      end.line != null && Math.abs(end.line - cardV) <= tol,
      `chart ${end.line}, overview ${card}`,
    );
  } else {
    // The liquidation's day, from the listing's last activity of the life.
    const last = Math.max(...days);
    const ld = Math.floor(pg.liqTs / 86400);
    check(
      `${tag}: the level ends on the liquidation's day`,
      last === ld,
      `last level day ${last}, liquidation day ${ld}`,
    );
  }
  const help = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the 110% line and Recovery Mode as not drawn`,
    help.includes("debt × 110%") && help.includes("Recovery Mode") && help.includes("not drawn"),
    help,
  );
}

/** Beside a pane a key scrolls the list and the cursor follows it: wait for
 *  the last stop. */
async function atLastStop(page, sl) {
  for (let i = 0; i < 40; i++) {
    const [now, max] = await sl.evaluate((el) => [el.getAttribute("aria-valuenow"), el.getAttribute("aria-valuemax")]);
    if (now != null && now === max) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

/** The forks and Polaris (ui-jobs 328 step 6): the collateral's price with
 *  the level debt × the minimum ÷ collateral. It opens on the collateral; on
 *  an open position today's level is the card's "Liquidates at" (a fork) or
 *  the card's price × 115 % ÷ its ratio (Polaris, whose card states no
 *  level); on a closed or liquidated one the level ends on that day; where
 *  Ebisu's minimum moved, the level steps by the two minimums' ratio on that
 *  day; the how-to-read names the minimum and what is not drawn. Beside a
 *  pane the figures are labels on the chart's scale, the line over the chart
 *  names the asset, and the overview states the card's figures. */
async function checkLevelView(page, tag, pg) {
  await onPrice(page);
  const want = pg.level;
  const pane = await inPane(page);
  const toggle = page.locator("[data-flow-level-toggle]");
  if (!check(`${tag}: the ${want.asset} price draws the level`, (await toggle.count()) === 1)) return;
  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  await page.waitForTimeout(150);
  const sl = page.locator(PRICE_STRIP).first();
  await sl.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(250);
  if (pane) check(`${tag}: End takes the cursor to the last day`, await atLastStop(page, sl));
  const end = await page.evaluate(
    (box) => {
      const chart = document.querySelector(box);
      const named = chart?.querySelector("[data-price-lines]") ?? chart;
      const lv = chart?.querySelector("[data-liq-readout]");
      return {
        line: lv ? Number(lv.getAttribute("data-liq-value")) : null,
        price: Number((chart?.querySelector("[data-price-readout]")?.textContent ?? "").replace(/[^\d.]/g, "")),
        asset: named?.querySelector("[data-price-asset]")?.getAttribute("data-price-asset"),
      };
    },
    pane ? PRICE_CHART : "[data-price-heading]",
  );
  check(`${tag}: it opens on the ${want.asset} price`, end.asset === want.asset, end.asset);
  const pts = await page.$$eval("[data-liq-level]", (ls) =>
    ls.flatMap((l) => {
      const v = (l.getAttribute("data-liq-values") ?? "").split(",");
      return (l.getAttribute("data-liq-days") ?? "")
        .split(",")
        .filter(Boolean)
        .map((d, i) => [Number(d), Number(v[i])]);
    }),
  );
  check(`${tag}: the level is drawn`, pts.length > 0, `${pts.length} days`);
  if (pts.length === 0) return;
  const days = pts.map((p) => p[0]);
  // A Trove on a branch whose pools the admin emptied after the shutdown
  // (Ebisu since 20 Aug 2026) is open with no liquidation to state: its card
  // draws no "Liquidates at", and beside a pane the overview gives the reason
  // under a notice of the withdrawal. On any other shut-down branch the Trove
  // can still be liquidated, and takes an open Trove's checks.
  const emptied = pane
    ? /withdrew the pool.s collateral/.test(
        (await page.locator("[data-trove-position-notice]").allTextContents()).join(" "),
      )
    : await page
        .$eval(
          "[data-card-status]",
          (e) =>
            e.getAttribute("data-card-status") === "shut down" &&
            /^\s*pool holds 0 /.test(document.querySelector("[data-pool-coll]")?.textContent ?? ""),
        )
        .catch(() => false);
  const overview = await page
    .locator(
      `:is([data-first-view-figure="Liquidation price"], [data-first-view-figure="Liquidates at"])${OVERVIEW_ONLY}`,
    )
    .evaluateAll((els) => els.map((el) => el.lastElementChild?.textContent?.trim() ?? ""));
  if (want.runsPast != null)
    check(
      `${tag}: the level runs past the shutdown`,
      Math.max(...days) > want.runsPast,
      `last ${Math.max(...days)}, shut down on ${want.runsPast}`,
    );
  if (want.card === "liquidates-at" && emptied) {
    if (pane)
      check(
        `${tag}: an emptied branch's overview states no liquidation price`,
        overview.length === 1 && overview[0] === "branch shut down",
        JSON.stringify(overview),
      );
    else {
      const rows = await page.$$('[data-panel-row="liquidates-at"]');
      check(`${tag}: an emptied branch's card states no "Liquidates at"`, rows.length === 0, `${rows.length} rows`);
    }
    // The level stops at the branch's shutdown: nothing is drawn after it.
    check(
      `${tag}: the level ends on the shutdown's day`,
      Math.max(...days) === want.shutdownDay,
      `last ${Math.max(...days)}, want ${want.shutdownDay}`,
    );
  } else if (want.card === "liquidates-at") {
    const card = pane
      ? (overview[0] ?? "")
      : await page.$eval('[data-panel-row="liquidates-at"] dd', (d) => d.textContent ?? "").catch(() => "");
    // Beside a pane a Trove's overview states the fall to that price in its place.
    const drop = pane
      ? await page
          .locator(`[data-first-view-figure="Liquidates on a drop of"]${OVERVIEW_ONLY} > :last-child`)
          .first()
          .textContent({ timeout: 2000 })
          .catch(() => "")
      : "";
    // The overview rounds the fall down to a whole per cent (`fallText`).
    const under = 1 - end.line / end.price - parseFloat(drop) / 100;
    if (!card && drop)
      check(
        `${tag}: today's level is the price the overview's "Liquidates on a drop of" names`,
        end.line != null && end.price > 0 && under > -0.0005 && under < 0.0101,
        `chart ${end.line}, price ${end.price}, overview ${drop}`,
      );
    else
      check(
        `${tag}: today's level is the card's "Liquidates at"`,
        statesPrice(card, end.line),
        `chart ${end.line}, card ${card}`,
      );
  } else if (want.card === "polaris") {
    const ratio = await page.$eval('[data-figure="collateral-ratio"]', (d) => d.textContent ?? "").catch(() => "");
    const icr = Number(ratio.replace(/[,%\s≈]/g, "")) / 100;
    const worked = (end.price * 1.15) / icr;
    check(
      `${tag}: today's level is the card's price × 115% ÷ its ratio`,
      end.line != null && Math.abs(end.line - worked) / worked < 0.001,
      `chart ${end.line}, card ratio ${ratio} at ${end.price}: ${worked}`,
    );
  } else {
    check(
      `${tag}: the level ends on the close's day`,
      Math.max(...days) === want.endDay,
      `last ${Math.max(...days)}, want ${want.endDay}`,
    );
  }
  if (want.step) {
    const at = (d) => pts.find((p) => p[0] === d)?.[1];
    const a = at(want.step.day - 1);
    const b = at(want.step.day);
    check(
      `${tag}: the level steps where the minimum moved`,
      a != null && b != null && Math.abs(b / a - want.step.ratio) < 0.002,
      `${a} → ${b}, ${b / a} against ${want.step.ratio}`,
    );
  }
  const help = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the minimum`,
    want.help.every((w) => help.includes(w)),
    help,
  );
}

/** Sky Savings (ui-jobs 328 step 5, ruling 8): the share price, chi in USDS,
 *  in place of the sUSDS price; each completed day at its drip block; today
 *  (on an open position) the card's share price; no level; the how-to-read
 *  names chi and the drip. */
async function checkShareLine(page, tag) {
  await onPrice(page);
  const line = await page.$eval("[data-price-line]", (g) => ({
    key: g.getAttribute("data-price-line"),
    observed: (g.getAttribute("data-price-observed") ?? "").split(",").filter(Boolean).length,
  }));
  check(
    `${tag}: the chart draws the share price (chi)`,
    line.key === "sky-savings:chi" && line.observed > 0,
    JSON.stringify(line),
  );
  const sl = page.locator(PRICE_STRIP).first();
  await sl.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(250);
  // In a pane the price is a label on the chart's scale, a figure with no
  // unit, and the line over the chart names it. The overview states the card's
  // figures.
  const pane = await inPane(page);
  const box = pane ? PRICE_CHART : "[data-price-heading]";
  const priced = pane ? /^\s*(\d+\.\d{6})\s*$/ : /(\d+\.\d{6}) USDS/;
  const readout = () =>
    page.$eval(box, (h) => ({
      text: h.querySelector("[data-price-readout]")?.textContent ?? "",
      block: h.querySelector("[data-price-readout]")?.getAttribute("data-price-block") ?? "",
      toggle: document.querySelector("[data-flow-level-toggle]") != null,
    }));
  const end = await readout();
  if (pane)
    check(
      `${tag}: the line over the chart names the share price`,
      (await page
        .locator(`${PANE} [data-price-lines]`)
        .first()
        .innerText()
        .then((t) => t.trim())
        .catch(() => "")) === "sUSDS share price",
    );
  check(`${tag}: the share price has no level`, !end.toggle, JSON.stringify(end));
  check(`${tag}: the share price rests on a block`, /^\d+$/.test(end.block), JSON.stringify(end));
  const card = await page
    .$eval(
      pane ? `[data-first-view-figure="Share price"]${OVERVIEW_ONLY}` : '[data-panel-row="share-price"] dd',
      (d) => d.textContent ?? "",
    )
    .catch(() => "");
  const held = pane
    ? await page.$eval("[data-first-view-summary]", (d) => d.textContent ?? "")
    : await page.$eval('[data-card-head="worth"]', (d) => d.textContent ?? "").catch(() => "");
  const chartV = end.text.match(priced)?.[1];
  const cardV = card.match(/= (\d+\.\d{6}) USDS/)?.[1];
  if (!held.includes(pane ? "This position holds no sUSDS now." : "nothing held"))
    check(
      `${tag}: today's share price is the card's`,
      chartV != null && chartV === cardV,
      `chart ${end.text}, card ${card}`,
    );
  else
    check(
      `${tag}: a closed position's share price stands at its close, under today's`,
      chartV != null && Number(chartV) <= Number(cardV),
      `chart ${end.text}, card ${card}`,
    );
  // A past day: chi at its day's drip block, in the receipt's words.
  if (pane) check(`${tag}: Home takes the cursor to the first day`, await keysTo(page, sl, 0));
  else {
    await page.keyboard.press("Home");
    await page.waitForTimeout(250);
  }
  const first = await readout();
  check(
    `${tag}: the first day's share price is chi at a drip block`,
    (pane ? priced : /USDS/).test(first.text) && /^\d+$/.test(first.block),
    JSON.stringify(first),
  );
  const help = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the share price's source`,
    help.includes("The sUSDS share price") && help.includes("chi") && help.includes("drip"),
    help,
  );
}

/** Alchemix V3 (step 6): the vault's share price stands in the list beside
 *  the LTV, one point per day with a reading at that reading's
 *  block, drawn dotted between, today the card's "Share price" row to six
 *  places, or beside a pane the terms of the position today in full, at the card's reading
 *  block; it carries the level; the bound line's receipt says it is today's,
 *  held across the life. */
async function checkAlchemixShare(page, tag, pg) {
  await onPrice(page);
  // Beside a pane the figures stand by the chart.
  const pane = await inPane(page);
  const box = pane ? PANE : "[data-price-heading]";
  const settle = (ms) => (pane ? settledDate(page) : page.waitForTimeout(ms));
  const picker = page.locator("button[data-price-picker]");
  const pick = async (asset) => {
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${asset}"]`).first().click();
    await page.waitForTimeout(300);
  };
  await picker.click();
  await page.waitForSelector('[role="listbox"] [data-price-asset]', { timeout: 5000 }).catch(() => {});
  const listed = await listedAssets(page);
  await page.keyboard.press("Escape");
  check(
    `${tag}: the list holds the LTV and the share price alone`,
    listed.length === 2 && listed[0] === "LTV",
    listed.join(","),
  );
  // The threshold line's words, on the LTV.
  const sl = page.locator(PRICE_STRIP).first();
  await sl.focus();
  await page.keyboard.press("End");
  await settle(250);
  const liqText = await page.$eval(box, (h) => {
    const lv = h.querySelector("[data-liq-readout]");
    return lv?.closest("[data-prov]")?.getAttribute("data-prov-summary") ?? lv?.textContent ?? "";
  });
  const levelHelp = await howToRead(page, "price");
  check(
    `${tag}: the threshold line's words say it is the threshold in force at each event`,
    /liquidation threshold in force at each event/.test(levelHelp) &&
      /read at the block of each day's last event/.test(levelHelp),
    liqText || levelHelp.slice(0, 300),
  );
  await pick(listed[1]);
  const line = await page.$eval("[data-price-line]", (g) => ({
    key: g.getAttribute("data-price-line") ?? "",
    observed: (g.getAttribute("data-price-observed") ?? "").split(",").filter(Boolean).map(Number),
    carried: (g.getAttribute("data-price-carried") ?? "").split(",").filter(Boolean).length,
    dotted: (g.getAttribute("data-price-dotted") ?? "").split(",").filter(Boolean).length,
    dottedDays: (g.getAttribute("data-price-dotted") ?? "").split(",").filter(Boolean).map(Number),
    grain: g.getAttribute("data-price-grain"),
  }));
  check(
    `${tag}: the chart draws the vault's share price per reading, dotted between`,
    /^alchemix:[\w-]+:share-price$/.test(line.key) &&
      line.observed.length > 0 &&
      line.grain === "daily" &&
      (line.carried === 0 || line.dotted > 0),
    JSON.stringify({ ...line, observed: line.observed.length }),
  );
  await sl.focus();
  await page.keyboard.press("End");
  await settle(300);
  const end = await page.$eval(box, (h) => {
    const r = h.querySelector("[data-price-readout]");
    return {
      text: r?.textContent ?? "",
      block: r?.getAttribute("data-price-block") ?? "",
      toggle: document.querySelector("[data-flow-level-toggle]") != null,
    };
  });
  // Beside a pane the share price is in the terms of the position today in full.
  if (pane) await openStanding(page);
  const card = await page
    .$eval(pane ? `${STANDING} [data-alchemix-terms]` : '[data-panel-row="share-price"] dd', (d) => d.textContent ?? "")
    .catch(() => "");
  const cardV = card.match(/(\d+\.\d{6})/)?.[1];
  const chartV = end.text.match(/(\d+\.\d{6})/)?.[1];
  if (!pg.alchemix.closed) {
    const reading = await page
      .$eval(
        pane ? "[data-first-view-foot]" : "[data-card-notice] a, [data-position-card] a[href*='/block/']",
        (a) => a.textContent ?? "",
      )
      .catch(() => "");
    check(
      `${tag}: today's share price is the ${pane ? "position today in full" : "card"}'s (${cardV})`,
      chartV != null && chartV === cardV,
      `chart ${end.text}, ${pane ? "position today in full" : "card"} ${card}`,
    );
    check(
      `${tag}: today's share price rests on the card's reading block`,
      /^\d+$/.test(end.block) && (reading === "" || reading.replace(/,/g, "").includes(end.block)),
      `chart ${end.block}, card ${reading}`,
    );
    check(`${tag}: the share price carries the level`, end.toggle, JSON.stringify(end));
  } else
    check(
      `${tag}: a closed position's ${pane ? "position today in full" : "card"} states no share price today`,
      cardV == null,
      card,
    );
  const help = await howToRead(page, "price");
  check(
    `${tag}: the how-to-read names the share price's source`,
    help.includes("convertToAssets") && help.includes("drawn dotted"),
    help.slice(0, 400),
  );
  await pick("LTV");
}

/** The card's top-row figure as `fmtNative` prints it
 *  (components/shared/price-pill.tsx). */
const fmtNative = (v, unit) =>
  v < 1
    ? `${v.toFixed(4)} ${unit}`
    : v < 100
      ? `${v.toFixed(2)} ${unit}`
      : v < 10_000
        ? `${Math.round(v).toLocaleString("en-US")} ${unit}`
        : `${(v / 1000).toFixed(1)}K ${unit}`;

/** A family's line in place of an asset's price (step 7, `shareLine`): a
 *  vault's share price, Maple's pool rate, Frankencoin's declared liquidation
 *  price. The line is drawn with no level; stepping back from today over the
 *  days with events, each day's figure rests on a block (Frankencoin: the
 *  day's last MintingUpdate's price, the line stepping only where the rows
 *  moved it); today's is the card's; the how-to-read names the source. */
async function checkFamilyLine(page, tag, pg) {
  await onPrice(page);
  const kind = pg.family.kind;
  // Beside a pane the figures stand by the chart, the cursor follows the list
  // and a step is a row, so a day can take several.
  const pane = await inPane(page);
  const settle = (ms) => (pane ? settledDate(page) : page.waitForTimeout(ms));
  const KEY = {
    vault: /^vault:0x[0-9a-f]+:share-price$/,
    pool: /^maple:.+:pool-rate$/,
    declared: /^frankencoin:declared-price$/,
  };
  const line = await page.$eval("[data-price-line]", (g) => ({
    key: g.getAttribute("data-price-line") ?? "",
    observed: (g.getAttribute("data-price-observed") ?? "").split(",").filter(Boolean).map(Number),
    grain: g.getAttribute("data-price-grain"),
  }));
  check(
    `${tag}: the chart draws the ${kind === "vault" ? "share price" : kind === "pool" ? "pool rate" : "declared liquidation price"}`,
    KEY[kind].test(line.key) && line.observed.length > 0 && line.grain === (kind === "declared" ? "event" : "daily"),
    JSON.stringify({ ...line, observed: line.observed.length }),
  );
  const sl = page.locator(PRICE_STRIP).first();
  await sl.focus();
  await page.keyboard.press("End");
  await settle(300);
  const readout = () =>
    page.$eval(pane ? PANE : "[data-price-heading]", (h) => {
      const r = h.querySelector("[data-price-readout]");
      return {
        text: r?.textContent ?? "",
        day: Number(r?.getAttribute("data-price-day") ?? NaN),
        block: r?.getAttribute("data-price-block") ?? "",
        carried: r?.getAttribute("data-price-carried") != null,
        none: r?.hasAttribute("data-price-none") ?? true,
        toggle: document.querySelector("[data-flow-level-toggle]") != null,
      };
    });
  const end = await readout();
  check(`${tag}: no level`, !end.toggle, JSON.stringify(end));
  const num = (t) => Number((t.match(/[\d,]+\.\d+/)?.[0] ?? "").replace(/,/g, ""));
  const v = num(end.text);
  const today = Math.floor(Date.now() / 86_400_000);
  const open = end.day >= today - 1 && line.observed.includes(end.day);
  if (kind === "vault") {
    // The strip's first price: inline since ui-jobs 856, else in the
    // trigger button where a strip draws it there.
    const card = await page
      .$eval("[data-latest-prices]", (s) => {
        const e = s.querySelector("[data-latest-price] .tabular-nums") ?? s.querySelector("button .tabular-nums");
        return e?.textContent?.trim() ?? "";
      })
      .catch(() => "");
    const unit = card.replace(/^[\d.,K]+\s*/, "");
    if (open)
      check(
        `${tag}: today's share price is the card's (${card}), read at the page's block`,
        card !== "" && fmtNative(v, unit) === card && /^\d+$/.test(end.block),
        `chart ${end.text} at ${end.block}, card ${card}`,
      );
  } else if (kind === "pool") {
    const pool = line.key.split(":")[1];
    // Beside a pane the overview states each pool's shares and their rate.
    const card = await page
      .$$eval(
        pane ? `[data-first-view-figure]${OVERVIEW_ONLY}` : "[data-panel-row]",
        (rows, pool) => {
          // A pool's key is its share token's name in lower case.
          const r = rows.find((e) => {
            const name = e.getAttribute("data-first-view-figure") ?? e.getAttribute("data-panel-row") ?? "";
            return [`${pool} held`, `shares-${pool}`].includes(name.toLowerCase());
          });
          return r?.textContent?.match(/@\s*(\d+\.\d{4})/)?.[1] ?? "";
        },
        pool,
      )
      .catch(() => "");
    if (open)
      check(
        `${tag}: today's pool rate is the card's exit rate (@ ${card})`,
        card !== "" && v.toFixed(4) === card,
        `chart ${end.text}, card @ ${card}`,
      );
  } else {
    const position = pg.path.split("/").pop();
    const chain = await hostFetch(`${BASE}/api/chain/frankencoin/position?position=${position}`)
      .then((r) => r.json())
      .catch(() => null);
    const live = chain?.liqPrice;
    if (open && live != null)
      check(
        `${tag}: today's declared price is the position's price() (${live})`,
        Math.abs(v - live) < 0.005,
        `chart ${end.text}, price() ${live}`,
      );
  }
  // Back over the days with events: each figure rests on a block.
  const PREV = '[data-flow-step="back"]';
  const steps = [];
  for (let i = 0; i < (pane ? 24 : 12); i++) {
    const prev = page.locator(PREV).first();
    if ((await prev.count()) === 0 || (await prev.isDisabled())) break;
    await prev.click();
    await settle(250);
    const r = await readout();
    if (steps.length && steps[steps.length - 1].day === r.day) {
      if (pane) continue;
      break;
    }
    steps.push(r);
  }
  const bad = steps.filter((r) => r.none || r.carried || !/^\d+$/.test(r.block));
  check(
    `${tag}: each day with an event reads its figure at a block of that day (${steps.length} days)`,
    steps.length > 0 && bad.length === 0,
    bad.map((r) => `${r.day}: ${r.text} @${r.block}${r.carried ? " carried" : ""}`).join("; "),
  );
  if (kind === "declared") {
    // The rows: each day's last MintingUpdate price, and the days the owner moved it.
    const position = pg.path.split("/").pop();
    const tl = await hostFetch(`${BASE}/api/frankencoin/timeline?position=${position}`)
      .then((r) => r.json())
      .catch(() => null);
    const rows = (tl?.events ?? [])
      .map((e) => ({ day: Math.floor(e.timestamp / 86_400), block: e.blockNumber, c: e.context?.data ?? {} }))
      .filter((r) => r.c.liqPrice != null)
      .sort((a, b) => a.block - b.block);
    const dayEnd = new Map();
    for (const r of rows) dayEnd.set(r.day, Number(r.c.liqPrice));
    const off = steps.filter((r) => dayEnd.has(r.day) && Math.abs(num(r.text) - dayEnd.get(r.day)) > 0.005);
    check(
      `${tag}: each event day's declared price is its last MintingUpdate's`,
      steps.some((r) => dayEnd.has(r.day)) && off.length === 0,
      off.map((r) => `${r.day}: ${r.text} against ${dayEnd.get(r.day)}`).join("; "),
    );
    // The line steps only on a day a row moved the price.
    const moved = new Set(
      rows
        .filter((r) => r.c.liqPriceBefore != null && Number(r.c.liqPriceBefore) !== Number(r.c.liqPrice))
        .map((r) => r.day),
    );
    const ordered = [...steps].reverse();
    const stepsOff = ordered.filter((r, i) => i > 0 && num(r.text) !== num(ordered[i - 1].text) && !moved.has(r.day));
    check(
      `${tag}: the declared price steps only on a day a MintingUpdate moved it`,
      stepsOff.length === 0,
      stepsOff.map((r) => r.day).join(","),
    );
    if (pg.family.moved) {
      const adjusted = rows.filter((r) => r.c.eventType === "adjust_price" && moved.has(r.day)).map((r) => r.day);
      const stepped = ordered.filter((r, i) => i > 0 && num(r.text) !== num(ordered[i - 1].text)).map((r) => r.day);
      check(
        `${tag}: the declared price steps at the owner's adjust_price rows`,
        adjusted.length > 0 && adjusted.filter((d) => d > ordered[0].day).every((d) => stepped.includes(d)),
        `adjust_price ${adjusted.join(",")}, stepped ${stepped.join(",")}`,
      );
    }
  }
  const help = await howToRead(page, "price");
  const words = {
    vault: ["share price", "convertToAssets", "drawn dotted"],
    pool: ["pool rate", "straight line", "exit rate"],
    declared: ["declared", "MintingUpdate", "no market price is drawn"],
  }[kind];
  check(
    `${tag}: the how-to-read names the source`,
    words.every((w) => help.includes(w)),
    help.slice(0, 400),
  );
}

/** The how-to-read's value-line sentence names the unit the value pane is
 *  drawn in (ui-jobs 328): USD where the page values in dollars, else the
 *  token or tokens the pane's figures are in. */
async function checkValueUnit(page, tag, pg) {
  const help = await howToRead(page, "chart");
  // A page with no collateral and debt names what its value line is
  // (`valueLine`: the holding's value in its unit, each side's in its token).
  if (pg.valueLine) {
    const line = help.match(/The value line\s*—\s*([^•]*?) at each day's close\./)?.[1] ?? "";
    check(
      `${tag}: the how-to-read's value line names what it draws (${line})`,
      pg.valueLine.test(line),
      line || help.slice(0, 300),
    );
    return;
  }
  const sentence = help.match(/The value line\s*—\s*collateral and debt in ([^.]*?) at each day/)?.[1] ?? "";
  if (pg.unit === "USD")
    check(`${tag}: the how-to-read's value line is in USD`, sentence === "USD", sentence || help.slice(0, 300));
  else
    check(
      `${tag}: the how-to-read's value line names the token unit (${sentence})`,
      sentence !== "" && sentence !== "USD" && /^[\w.$-]+( and [\w.$-]+)?$/.test(sentence),
      sentence || help.slice(0, 300),
    );
}

/** An asset picked from the health view's list draws its liquidation level
 *  (ruling 15): at least one listed asset has a level drawn on its chart. */
async function checkPickedLevel(page, tag, listedAll, pg = {}) {
  await onPrice(page);
  const picker = page.locator("button[data-price-picker]");
  const drawn = [];
  // A Comet's base is listed twice where the account has both supplied and
  // borrowed it (its supply and its debt): each listed entry is picked.
  for (const [sym, nth] of listedAll
    .map((x, i) => [x, listedAll.slice(0, i).filter((y) => y === x).length])
    .filter(([x]) => x !== healthView(pg).label)) {
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${sym}"]`).nth(nth).click();
    await page.waitForTimeout(250);
    const days = await page.$$eval("[data-liq-level]", (ls) =>
      ls.reduce((n, l) => n + (l.getAttribute("data-liq-days") ?? "").split(",").filter(Boolean).length, 0),
    );
    if (days > 0) drawn.push(`${sym} ${days}`);
  }
  check(`${tag}: an asset picked from the list draws its level`, drawn.length > 0, drawn.join(", ") || "none");
  await picker.click();
  await page.locator(`[role="listbox"] [data-price-asset="${healthView(pg).label}"]`).click();
  await page.waitForTimeout(250);
}

/** The health checks on a page the price checks do not read (`lwOnly`): its
 *  tip's level toggle, the list, the health checks and a
 *  picked asset's level. */
async function checkHealthAlone(page, tag, pg) {
  await onPrice(page);
  await checkLevelToggle(page, tag, pg);
  const picker = page.locator("button[data-price-picker]");
  let listedAll = [];
  if ((await picker.count()) > 0) {
    await picker.click();
    await page.waitForSelector('[role="listbox"] [data-price-asset]', { timeout: 5000 }).catch(() => {});
    listedAll = await page.$$eval("[data-price-asset]", (bs) => bs.map((b) => b.dataset.priceAsset));
    await page.keyboard.press("Escape");
  }
  await checkHealth(page, tag, pg, listedAll);
  if (!pg.noLevel) await checkPickedLevel(page, tag, listedAll, pg);
  if (pg.v4Spoke) await checkV4Levels(page, tag, pg, listedAll);
  if (pg.basket) await checkBasketLevels(page, tag, pg, listedAll);
}

/** Moonwell, Compound V2 and V3: each collateral's level today is ruling 7's,
 *  the price at which the health factor reaches 1 with every other balance
 *  and price held, worked from the card's chain read (each entered market's
 *  collateral factor; each Comet collateral's liquidate factor). Compared as
 *  a share of the price, which is unit-free (a Comet quotes in its base unit).
 *  A level more than ten times from the price is not drawn. */
async function checkBasketLevels(page, tag, pg, listedAll) {
  await onPrice(page);
  const body = await hostFetch(`${BASE}${pg.basket.url}`).then((r) => r.json());
  const row = pg.basket.market ? (body.positions ?? []).find((x) => x.market === pg.basket.market) : body;
  const lines = [];
  if (pg.basket.kind === "ctoken") {
    for (const m of row?.markets ?? [])
      lines.push({
        symbol: m.symbol,
        coll: m.supplyUnderlying,
        debt: m.borrowUnderlying,
        price: m.priceUsd ?? 0,
        lt: m.entered ? (m.collateralFactor ?? 0) : 0,
      });
  } else if (row) {
    for (const c of row.collateral ?? [])
      lines.push({
        symbol: c.symbol,
        coll: Number(c.balanceRaw) / 10 ** c.decimals,
        debt: 0,
        price: c.price,
        lt: c.liquidateCollateralFactor,
      });
    lines.push({
      symbol: row.baseSymbol,
      coll: 0,
      debt: Number(row.borrowBalanceRaw) / 10 ** row.baseDecimals,
      price: row.basePrice,
      lt: 0,
    });
  }
  const w = lines.reduce((n, l) => n + l.coll * l.price * l.lt, 0);
  const debt = lines.reduce((n, l) => n + l.debt * l.price, 0);
  const want = new Map();
  for (const l of lines) {
    const cw = l.coll * l.lt;
    if (!(cw > 0) || !(l.price > 0)) continue;
    const share = (debt - l.debt * l.price - (w - cw * l.price)) / (cw - l.debt) / l.price;
    if (share > 0.1 && share < 10) want.set(l.symbol, share);
  }
  const picker = page.locator("button[data-price-picker]");
  const sl = page.locator(PRICE_STRIP).first();
  const got = [];
  const bad = [];
  for (const [sym, share] of want) {
    const listed = listedAll.find((x) => x.toLowerCase() === sym.toLowerCase());
    if (!listed) {
      bad.push(`${sym} not listed`);
      continue;
    }
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${listed}"]`).first().click();
    await sl.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(250);
    const v = await page.$eval("[data-liq-readout]", (e) => Number(e.getAttribute("data-liq-value"))).catch(() => null);
    const price = await page
      .$eval("[data-price-readout]", (e) => Number((e.textContent ?? "").replace(/[^\d.]/g, "")))
      .catch(() => null);
    const s = v != null && price ? v / price : null;
    got.push(`${sym} ${s?.toFixed(4)} / ${share.toFixed(4)}`);
    if (s == null || Math.abs(s - share) > 0.015 * share) bad.push(sym);
  }
  check(
    `${tag}: each collateral's level today is ruling 7's from the card's read`,
    want.size > 0 && bad.length === 0,
    `${got.join(", ")}${bad.length ? `; off: ${bad.join(",")}` : ""}`,
  );
  await picker.click();
  await page.locator(`[role="listbox"] [data-price-asset="${healthView(pg).label}"]`).click();
  await page.waitForTimeout(250);
}

/** Aave V4: each collateral's level today is its `assetLiqPrices` entry
 *  (lib/aave-v4/utils/position-calculation.ts), worked here from the spoke's
 *  state and the oracle now; with one collateral, its price ÷ the health
 *  factor. A level more than ten times from the price is not drawn. */
async function checkV4Levels(page, tag, pg, listedAll) {
  await onPrice(page);
  const wallet = pg.path.split("/").pop();
  const [pos, oracle] = await Promise.all([
    hostFetch(`${BASE}/api/chain/aave-v4/spoke-position?wallet=${wallet}&spoke=${pg.v4Spoke}`).then((r) => r.json()),
    hostFetch(`${BASE}/api/oracle/aave-v4`).then((r) => r.json()),
  ]);
  const supplies = [];
  let debt = 0;
  for (const r of pos.reserves ?? []) {
    const price = oracle.prices?.[r.address]?.usd;
    if (price == null) continue;
    const amt = (raw) => Number(raw) / 10 ** r.decimals;
    if (amt(r.supplyBalanceRaw) > 0)
      supplies.push({ symbol: r.symbol, amount: amt(r.supplyBalanceRaw), price, lt: r.isCollateral ? (r.lt ?? 0) : 0 });
    debt += amt(r.debtBalanceRaw) * price;
  }
  const weighted = supplies.reduce((n, x) => n + x.amount * x.price * x.lt, 0);
  const coll = supplies.filter((x) => x.lt > 0);
  const want = new Map();
  for (const x of coll) {
    const lv =
      coll.length === 1
        ? x.price / (weighted / debt)
        : (debt - (weighted - x.amount * x.price * x.lt)) / (x.amount * x.lt);
    if (lv > x.price / 10 && lv < x.price * 10) want.set(x.symbol, lv);
  }
  const picker = page.locator("button[data-price-picker]");
  const sl = page.locator(PRICE_STRIP).first();
  const got = [];
  const bad = [];
  for (const [sym, lv] of want) {
    if (!listedAll.includes(sym)) {
      bad.push(`${sym} not listed`);
      continue;
    }
    await picker.click();
    await page.locator(`[role="listbox"] [data-price-asset="${sym}"]`).click();
    await sl.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(250);
    const v = await page.$eval("[data-liq-readout]", (e) => Number(e.getAttribute("data-liq-value"))).catch(() => null);
    got.push(`${sym} ${v?.toFixed(4)} / ${lv.toFixed(4)}`);
    if (v == null || Math.abs(v - lv) > 0.01 * lv) bad.push(sym);
  }
  check(
    `${tag}: each collateral's level today is its assetLiqPrices entry`,
    want.size > 0 && bad.length === 0,
    `${got.join(", ")}${bad.length ? `; off: ${bad.join(",")}` : ""}`,
  );
  await picker.click();
  await page.locator(`[role="listbox"] [data-price-asset="${HEALTH}"]`).click();
  await page.waitForTimeout(250);
}

/** The price tip's level line: hidden until the triangle toggle is pressed,
 *  the chart's level line drawn either way. Leaves the level shown, for the
 *  readout checks that follow. */
async function checkLevelToggle(page, tag, pg = {}) {
  await onPrice(page);
  const toggle = page.locator("[data-flow-level-toggle]");
  const pane = await inPane(page);
  if (
    !check(
      `${tag}: the ${pane ? "price lines' heading" : "price tip"} has the level toggle`,
      (await toggle.count()) === 1,
    )
  )
    return;
  const state = () =>
    page.evaluate(() => ({
      pressed: document.querySelector("[data-flow-level-toggle]")?.getAttribute("aria-pressed"),
      readout: !!document.querySelector("[data-liq-readout]"),
      lines: document.querySelectorAll("[data-liq-level]").length,
    }));
  const first = await state();
  await toggle.click();
  await page.waitForTimeout(150);
  const second = await state();
  // Beside a pane the level is shown on open and the toggle hides it.
  const [off, on] = pane ? [second, first] : [first, second];
  check(
    pane
      ? `${tag}: the level is read out on open and the toggle hides it; the chart's level line stays`
      : `${tag}: the level line is hidden until the toggle shows it; the chart's level line stays`,
    off.pressed === "false" &&
      !off.readout &&
      on.pressed === "true" &&
      // A close day with no debt has no level to read out.
      (on.readout || !!pg.endsClosed || !!pg.noDebt) &&
      off.lines > 0 &&
      on.lines === off.lines,
    `off ${JSON.stringify(off)}, on ${JSON.stringify(on)}`,
  );
  if (pane) {
    await toggle.click();
    await page.waitForTimeout(150);
    const again = await state();
    check(
      `${tag}: a second press shows the level again`,
      again.pressed === "true" && again.readout === first.readout && again.lines === first.lines,
      JSON.stringify(again),
    );
  }
}

/** The date tip's chevron: opens the day's events in a list of one height,
 *  which stays open while the steps move the cursor. */
async function checkEventsToggle(page, tag) {
  const toggle = page.locator("[data-flow-events-toggle]");
  if (!check(`${tag}: the date tip has the events chevron`, (await toggle.count()) === 1)) return;
  const state = () =>
    page.evaluate(() => {
      const list = document.querySelector("[data-flow-pip-tip]");
      return {
        expanded: document.querySelector("[data-flow-events-toggle]")?.getAttribute("aria-expanded"),
        h: list ? Math.round(list.getBoundingClientRect().height) : null,
        items: list ? list.querySelectorAll("li").length : null,
        none: !!list?.querySelector("[data-flow-pip-none]"),
      };
    });
  const closed = await state();
  await toggle.click();
  await page.waitForTimeout(150);
  const seen = [await state()];
  await page.locator("[data-flow-step=back]").click(TO_END);
  for (let i = 0; i < 4; i++) {
    await page.locator("[data-flow-step=on]").click();
    await page.waitForTimeout(100);
    seen.push(await state());
  }
  const heights = new Set(seen.map((s) => s.h));
  check(
    `${tag}: the chevron opens the day's events at one height, open while stepping`,
    closed.expanded === "false" &&
      closed.h == null &&
      seen.every((s) => s.expanded === "true" && s.h > 0 && (s.items > 0 || s.none)) &&
      heights.size === 1 &&
      seen.some((s) => s.items > 0),
    seen.map((s) => `${s.items ?? "-"}${s.none ? " none" : ""} @${s.h}px`).join(", "),
  );
  const on = page.locator("[data-flow-step=on]");
  if (await on.isEnabled()) await on.click(TO_END);
  await toggle.click();
  await page.waitForTimeout(100);
}

/** The Trove's rows, every page of them, as the page reads them. */
async function troveRows(path) {
  const [, , , , ct, id] = path.split("/");
  const rows = [];
  for (let offset = 0; offset <= 10_000; offset += 1000) {
    const body = await hostFetch(`${BASE}/api/trove/${ct}/${id}/timeline?limit=1000&offset=${offset}`).then((r) =>
      r.json(),
    );
    for (const e of body.events ?? []) {
      const c = e.context?.data;
      if (!c) continue;
      rows.push({
        id: e.id,
        block: e.blockNumber,
        ts: e.timestamp,
        logIndex: Number(String(e.id).split("_").pop()) || 0,
        price: c.collateralPrice > 0 ? c.collateralPrice : null,
        redemption: c.operation === "redeemCollateral",
        redemptionPrice: c.redemption?.redemptionPrice > 0 ? c.redemption.redemptionPrice : null,
        holds: c.stateAfter ? c.stateAfter.coll > 0 && c.stateAfter.debt > 0 : null,
        liquidation: c.operation === "liquidate",
      });
    }
    if (!body.pagination?.hasMore) break;
  }
  // Duplicated rows (a page boundary) once each, in the replay's order.
  const seen = new Set();
  return rows
    .filter((r) => {
      const k = r.id;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.ts - b.ts || a.block - b.block || a.logIndex - b.logIndex);
}

/** A fork Trove's rows (/api/<fork>/<branch>/<id>/timeline, the whole
 *  history in one answer): its id, its day and whether it is a redemption, for
 *  the protocol activity and phone row checks. */
async function forkRows(path, fork) {
  const parts = path.split("/");
  const [ct, id] = parts.slice(-2);
  const body = await hostFetch(`${BASE}/api/${fork}/${ct}/${id}/timeline`).then((r) => r.json());
  return (body.events ?? [])
    .map((e) => ({ id: e.id, ts: e.timestamp, redemption: e.actionType === "redeemCollateral" }))
    .sort((a, b) => a.ts - b.ts);
}

/** The block the level on `day` rests on: the last row by the day's end,
 *  where it holds collateral and debt (a row stating no after-state keeps the
 *  last state); on the day a row leaves nothing, the last row that held both;
 *  null where there is no level. */
function levelBlockOn(rows, day, nowS) {
  const end = Math.min((day + 1) * DAY, nowS);
  let held = false;
  let block = null;
  let lastHold = null;
  let dropDay = null;
  for (const r of rows) {
    if (r.ts > end) break;
    if (r.holds === false) {
      if (held) dropDay = Math.floor(r.ts / DAY);
      held = false;
    } else if (r.holds === true || held) {
      held = true;
      block = r.block;
      lastHold = r.block;
    }
  }
  return held ? block : dropDay === day ? lastHold : null;
}

/** The card's liquidation price format (lib/utils/liquidation-utils.ts). */
function formatLiquidationPrice(p) {
  if (p < 0.01) return "< $0.01";
  if (p < 1) return "$" + p.toFixed(3);
  if (p < 100) return "$" + p.toFixed(2);
  if (p < 1_000) return "$" + p.toFixed(0);
  if (p < 1_000_000) return "$" + (p / 1000).toFixed(p < 10_000 ? 2 : 1) + "K";
  return "$" + (p / 1_000_000).toFixed(2) + "M";
}

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

let checked = 0;
let failures = 0;
function check(name, ok, detail = "") {
  checked += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

/** Per asset symbol, the answer's observations by day: [price, block]. */
function answerSeries(kind, body, collSymbol) {
  const out = new Map();
  if (kind.endsWith("/flows")) {
    const held = new Set();
    for (const d of body.days ?? []) for (const b of d[4] ?? []) held.add(b[1]);
    for (const [addr, p] of Object.entries(body.prices ?? {})) {
      if (!held.has(addr)) continue;
      const sym = body.assets?.[addr]?.symbol ?? addr;
      out.set(sym, new Map((p.obs ?? []).filter((o) => o[1] > 0).map((o) => [o[0], [o[1], o[2] ?? null]])));
    }
  } else {
    out.set(collSymbol, new Map((body.obs ?? []).filter((o) => o[1] > 0).map((o) => [o[0], [o[1], o[2] ?? null]])));
  }
  return out;
}

/** No marks on the price line, and the level's days against the Trove's rows. */
async function checkTroveMarks(page, tag, pg, rows) {
  const marks = await page.$$eval("[data-price-event], [data-redemption-mark]", (cs) => cs.length);
  check(`${tag}: the price line carries no event or redemption marks`, marks === 0, `${marks} marks`);
  const levelDays = await page.$$eval("[data-liq-level]", (ps) =>
    ps.flatMap((p) => (p.dataset.liqDays ?? "").split(",").filter(Boolean).map(Number)),
  );
  const nowS = Date.now() / 1000;
  const lacking = levelDays.filter((d) => levelBlockOn(rows, d, nowS) == null);
  const liq = rows.find((r) => r.liquidation);
  const after = liq ? levelDays.filter((d) => d > Math.floor(liq.ts / DAY)) : [];
  check(
    `${tag}: the liquidation level draws no day the Trove's life lacks`,
    levelDays.length > 0 && lacking.length === 0 && after.length === 0,
    `${levelDays.length} days; without a holding row ${lacking.slice(0, 3)}; after the liquidation ${after.slice(0, 3)}`,
  );
  if (pg.trove === "liquidated")
    check(
      `${tag}: the level ends on the liquidation's day`,
      liq != null && Math.max(...levelDays) === Math.floor(liq.ts / DAY),
      `last ${Math.max(...levelDays)}, liquidation ${liq ? Math.floor(liq.ts / DAY) : "none"}`,
    );
}

/** The protocol activity chart (ruling 11, ui-jobs 452; Liquity V2's branch
 *  redemptions): a panel of its own under the events, titled by its scope,
 *  hidden at load on every Trove (ui-jobs 457); on Show its readout stands
 *  inside the panel from the first frame and ends at the cursor; its days are the route's over the life, from the first row's day to the close
 *  or today; each of the Trove's redemption days has the branch's
 *  redemptions, at least as many as the Trove's; the bars drawn are the days
 *  with BOLD redeemed and the tallest is the window's largest day (the scale
 *  is the square root, which keeps the order); its window and plot are the
 *  chart's, at open, after a scrub and after a zoom; the readout reads each
 *  stop's day as the route answers it, zero on a day it lists none; the
 *  how-to-read says the series is branch-wide and drawn by the square root;
 *  the charts hidden and shown again, the price tip stands inside the chart
 *  from its first frame and ends at the cursor. */
async function checkPace(page, tag, pg, rows, width) {
  await onChart(page);
  const t = `${tag} activity`;
  const unit = pg.paceUnit ?? "BOLD";
  // Beside a pane the panel has a tab of its own, Redemptions, and the chart is
  // hidden while that is chosen: it keeps its window and cursor, and its plot's
  // width is the one read before the tab changed.
  const pane = await inPane(page);
  const shownPlot = pane
    ? await page.locator(`${PANE} [data-flow-chart-engine=lw]`).first().getAttribute("data-flow-lw-plot-w")
    : null;
  const panel = () =>
    page.evaluate((shownPlot) => {
      const a = document.querySelector("[data-protocol-activity]");
      const w = document.querySelector(
        ":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]",
      );
      const h = document.querySelector("[data-activity-lw-from]");
      return a
        ? {
            title: a.getAttribute("data-protocol-activity"),
            shown: a.hasAttribute("data-protocol-activity-shown"),
            main: [
              w?.getAttribute("data-flow-lw-from"),
              w?.getAttribute("data-flow-lw-to"),
              shownPlot ?? w?.getAttribute("data-flow-lw-plot-w"),
            ],
            act: [
              h?.getAttribute("data-activity-lw-from"),
              h?.getAttribute("data-activity-lw-to"),
              h?.getAttribute("data-activity-lw-plot-w"),
            ],
          }
        : null;
    }, shownPlot);
  const level = (p) => p && p.main.every((v, i) => v != null && v !== "" && v === p.act[i]);
  const showP = (p) => (p ? `chart ${p.main.join("/")}, activity ${p.act.join("/")}` : "none");
  const own = new Map();
  for (const r of rows) if (r.redemption) own.set(Math.floor(r.ts / DAY), (own.get(Math.floor(r.ts / DAY)) ?? 0) + 1);
  let opening = null;
  if (pane) {
    check(`${t}: it is drawn once its tab is chosen`, (await panel()) == null);
    opening = await firstFrames(page, "tab");
    await page
      .waitForSelector(":is([data-flow-pace], [data-redemption-reach])", { state: "attached", timeout: 60000 })
      .catch(() => {});
    if (!check(`${t}: the pane shows the Redemptions tab`, await openPaneTab(page, "activity"))) return;
    // Where the branch's rates are read the tab draws the reach chart in the bars' place.
    if ((await page.locator("[data-redemption-reach]").count()) > 0) return checkReach(page, t, pg, rows, own, width);
  }
  const p0 = await panel();
  if (!check(`${t}: the protocol activity panel stands ${pane ? "in its tab" : "under the events"}`, p0 != null))
    return;
  check(
    `${t}: the title names the scope, "Whole ${pg.pace} branch · ${unit} redeemed a day"`,
    p0.title === `Whole ${pg.pace} branch · ${unit} redeemed a day`,
    p0.title,
  );
  if (pane) check(`${t}: it is shown with no button to press`, p0.shown, `shown ${p0.shown}`);
  else check(`${t}: it starts hidden`, !p0.shown, `shown ${p0.shown}, ${own.size} redemption days`);
  await page.locator("[data-protocol-activity]").scrollIntoViewIfNeeded();
  checkFirstFrames(t, "the readout", opening ?? (await firstFrames(page, "activity")));
  await page.waitForSelector("[data-protocol-activity-box] canvas", { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.locator("[data-protocol-activity]").scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  const p1 = await panel();
  check(`${t}: its window and plot are the chart's`, level(p1), showP(p1));
  const hook = await page.evaluate(() => {
    const e = document.querySelector("[data-flow-pace]");
    return e
      ? {
          label: e.getAttribute("data-flow-pace"),
          from: Number(e.getAttribute("data-pace-from")),
          to: Number(e.getAttribute("data-pace-to")),
          max: Number(e.getAttribute("data-pace-max")),
          days: (e.getAttribute("data-pace-days") ?? "")
            .split(",")
            .filter(Boolean)
            .map((x) => x.split(":").map(Number)),
          drawn: (e.getAttribute("data-flow-pace-drawn") ?? "")
            .split(",")
            .filter(Boolean)
            .map((x) => x.split(":").map(Number)),
        }
      : null;
  });
  if (!check(`${t}: the panel holds its days`, hook != null)) return;
  const today = Math.floor(Date.now() / 86_400_000);
  const first = Math.floor(rows[0].ts / DAY);
  const last =
    pg.paceTo === "today" || pg.trove === "redeemed" || pg.trove === "live"
      ? today
      : Math.floor(rows[rows.length - 1].ts / DAY);
  check(
    `${t}: the range read is the life, ${first} to ${last}, and the panel names the ${pg.pace} branch`,
    hook.from === first && hook.to === last && hook.label.startsWith(`Whole ${pg.pace} branch`),
    `${hook.from}–${hook.to} "${hook.label}"`,
  );
  const iso = (d) => new Date(d * 86_400_000).toISOString().slice(0, 10);
  const answer = await hostFetch(
    `${BASE}/api/${pg.paceFork ?? "liquity-v2"}/redemption-pace?branch=${pg.pace}&from=${iso(hook.from)}&to=${iso(hook.to)}`,
  ).then((r) => r.json());
  const want = new Map(
    (answer.days ?? []).map((d) => [Date.parse(`${d.day}T00:00:00Z`) / 86_400_000, { bold: d.bold, count: d.count }]),
  );
  const held = new Map(hook.days.map(([d, a, c]) => [d, { bold: a, count: c }]));
  const off = [...want].filter(([d, w]) => {
    const h = held.get(d);
    return !h || Math.abs(h.bold - w.bold) > 1e-6 || h.count !== w.count;
  });
  const extra = [...held.keys()].filter((d) => !want.has(d));
  check(
    `${t}: the panel holds the route's days, ${unit} and counts, nothing else`,
    off.length === 0 && extra.length === 0 && held.size === want.size,
    `${held.size} held, ${want.size} answered; off ${off.slice(0, 3).map((x) => x[0])}; extra ${extra.slice(0, 3)}`,
  );
  const short = [...own].filter(([d, n]) => (want.get(d)?.count ?? 0) < n);
  check(
    `${t}: each of the Trove's ${own.size} redemption days has at least its redemptions on the branch`,
    short.length === 0,
    short
      .slice(0, 3)
      .map(([d, n]) => `${d}: Trove ${n}, branch ${want.get(d)?.count ?? 0}`)
      .join("; "),
  );
  if (pg.neverRedeemed || pg.trove === "closed")
    check(`${t}: the Trove was never redeemed`, own.size === 0, `${own.size}`);
  // At All, the drawn bars are the days with BOLD, the tallest the largest.
  const positive = [...held].filter(([, h]) => h.bold > 0);
  const drawnDays = new Set(hook.drawn.map((b) => b[0]));
  const notHeld = [...drawnDays].filter((d) => !(held.get(d)?.bold > 0));
  const tallest = hook.drawn.reduce((a, b) => (a == null || b[3] < a[3] ? b : a), null);
  const maxDay = positive.reduce((a, b) => (a == null || b[1].bold > a[1].bold ? b : a), null);
  check(
    `${t}: the bars drawn are the days with ${unit} redeemed, the tallest the life's largest (${maxDay ? maxDay[1].bold.toFixed(0) : 0})`,
    notHeld.length === 0 &&
      drawnDays.size === positive.length &&
      (positive.length === 0 || (tallest && Math.abs(held.get(tallest[0]).bold - maxDay[1].bold) < 1e-6)) &&
      Math.abs(hook.max - (maxDay ? maxDay[1].bold : 0)) < 1e-6,
    `${drawnDays.size} drawn, ${positive.length} with ${unit}; not held ${notHeld.slice(0, 3)}`,
  );
  // A scrub on the chart and a zoom over the panel leave the two level.
  const strip = page
    .locator(
      pane
        ? `${PANE} [data-pane-activity] [data-flow-strip-mirror]`
        : '[data-flows-combined] [data-flow-strip-view="chart"]',
    )
    .first();
  const sb = await strip.boundingBox();
  if (sb) {
    await page.mouse.move(sb.x + sb.width * 0.3, sb.y + 30);
    await page.mouse.down();
    await page.mouse.move(sb.x + sb.width * 0.5, sb.y + 30, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const p2 = await panel();
    check(`${t}: after a scrub the window and plot are the chart's`, level(p2), showP(p2));
  }
  if (width >= 640) {
    const ab = await page.locator("[data-protocol-activity-box]").boundingBox();
    if (ab) {
      await page.mouse.move(ab.x + ab.width * 0.4, ab.y + 30);
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -200);
      await page.keyboard.up("Control");
      await page.waitForTimeout(1200);
      const p3 = await panel();
      check(
        `${t}: a zoom over the panel narrows the chart's window, the two level`,
        level(p3) && Number(p3.main[1]) - Number(p3.main[0]) < Number(p1.main[1]) - Number(p1.main[0]),
        showP(p3),
      );
      await page
        .locator(`${pane ? `${PANE} [data-pane-activity]` : "[data-flows-combined]"} [data-flow-range="All"]`)
        .click()
        .catch(() => {});
      await page.waitForTimeout(800);
    }
  }
  // The readout, stop by stop (every stop at 1280, every seventh at 390).
  const sl = page.locator(PRICE_STRIP).first();
  // The slider is the chart's, inert with its card while the pane shows
  // another: its keys are sent to it there, since it cannot hold the focus.
  const key = async (name, stop) => {
    if (!pane) return page.keyboard.press(name);
    await sl.evaluate(
      (el, key) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
      name,
    );
    if (stop != null)
      await page
        .waitForFunction(
          ([sel, stop]) => document.querySelector(sel)?.getAttribute("aria-valuenow") === String(stop),
          [PRICE_STRIP, stop],
          { timeout: 3000 },
        )
        .catch(() => {});
  };
  if (!pane) await sl.focus();
  await key("Home", 0);
  const max = Number(await sl.getAttribute("aria-valuemax"));
  const read = [];
  for (let i = 0; i <= max; i++) {
    if (i > 0) await key("ArrowRight", i);
    if (width < 640 && i % 7 !== 0 && i !== max) continue;
    await page.waitForTimeout(30);
    const r = await page
      .$eval("[data-pace-readout]", (e) => ({
        day: Number(e.getAttribute("data-pace-day")),
        bold: Number(e.getAttribute("data-pace-amount")),
        count: Number(e.getAttribute("data-pace-count")),
        text: e.textContent ?? "",
        prov: !!e.querySelector(".prov-locate-box, [data-prov-covered], [data-prov-inspect], [data-prov-pickable]"),
      }))
      .catch(() => null);
    read.push(r);
  }
  const wrong = read.filter((r) => {
    if (!r) return true;
    const w = want.get(r.day) ?? { bold: 0, count: 0 };
    const words =
      w.count === 0
        ? r.text.includes(`0 ${unit}`) && r.text.includes("no redemptions")
        : r.text.includes(`${Math.round(w.bold).toLocaleString("en-US")} ${unit}`) &&
          r.text.includes(`${w.count.toLocaleString("en-US")} redemption`);
    return Math.abs(r.bold - w.bold) > 1e-6 || r.count !== w.count || !words;
  });
  const zeros = read.filter((r) => r && r.count === 0).length;
  const busy = read.filter((r) => r && r.count > 0).length;
  check(
    `${t}: the readout states the route's day at ${read.length} stops (${busy} with redemptions, ${zeros} at zero)`,
    read.length > 0 && wrong.length === 0 && (want.size === 0 || busy > 0),
    wrong
      .slice(0, 3)
      .map((r) => (r ? `${r.day}: ${r.text}` : "no readout"))
      .join("; "),
  );
  if (BASE.includes("localhost"))
    check(
      `${t}: the readout's figure is inside a <Prov>`,
      read.every((r) => r?.prov),
    );
  await key("End", max);
  // Beside a pane the tab has no how-to-read, no button hides the charts, and
  // the price stands on the scale with no tip to place.
  if (pane) return void (await openPaneTab(page, "chart"));
  const help = await howToRead(page, "chart");
  check(
    `${t}: the how-to-read says the bars are the ${pg.pace} branch's, every Trove on it, drawn by the square root`,
    help.includes("The protocol activity chart") &&
      help.includes(`on the ${pg.pace} branch each day, every Trove on the branch, this one included`) &&
      help.includes("grows with the square root"),
    help.slice(0, 200),
  );
  // The figures and charts hidden and shown again: the price tip's first frames.
  const hide = page.locator('[data-flows-view-toggle="full"]').first();
  if ((await hide.count()) > 0) {
    await hide.click();
    await page.waitForTimeout(400);
    await page.locator("[data-flows-view-toggle]").first().scrollIntoViewIfNeeded();
    checkFirstFrames(`${tag} charts`, "the price tip", await firstFrames(page, "charts"));
    await page.waitForTimeout(1500);
  }
}

/** The Redemptions tab where the branch's rates are read (ui-jobs 1233): the
 *  reach chart's date line walks its days (every seventh at 390) and its
 *  readout states the redemption-pace route's BOLD and count for each; a day
 *  the Trove was redeemed names its share; every figure has a receipt. */
async function checkReach(page, t, pg, rows, own, width, answer = null) {
  const iso = (d) => new Date(d * 86_400_000).toISOString().slice(0, 10);
  const first = Math.floor(rows[0].ts / DAY);
  const today = Math.floor(Date.now() / 86_400_000);
  const days = (
    answer ??
    (await hostFetch(
      `${BASE}/api/liquity-v2/redemption-pace?branch=${pg.pace}&from=${iso(first)}&to=${iso(today)}`,
    ).then((r) => r.json()))
  ).days;
  const want = new Map((days ?? []).map((d) => [Date.parse(`${d.day}T00:00:00Z`) / 86_400_000, d]));
  await page.waitForSelector("[data-redemption-reach-box] canvas", { timeout: 30000 }).catch(() => {});
  check(`${t}: the reach chart is drawn`, (await page.locator("[data-redemption-reach-box] canvas").count()) > 0);
  check(`${t}: its three figures stand over it`, (await page.locator("[data-redemption-reach-head]").count()) === 1);
  const slider = page.locator("[data-redemption-reach] [role=slider]").first();
  if (!check(`${t}: its date line is a slider`, (await slider.count()) === 1)) return;
  await slider.focus();
  await page.keyboard.press("Home");
  const max = Number(await slider.getAttribute("aria-valuemax"));
  const read = new Map();
  for (let i = 0; i <= max; i++) {
    if (i > 0) await page.keyboard.press("ArrowRight");
    if (width < 640 && i % 7 !== 0 && i !== max) continue;
    await page.waitForTimeout(30);
    const r = await page
      .$eval("[data-reach-readout]", (e) => {
        const dd = [...e.querySelectorAll("dd")];
        return {
          day: Number(e.getAttribute("data-reach-readout")),
          redeemed: dd[0]?.textContent ?? "",
          mine: !!e.querySelector("[data-reach-to-event]"),
          prov: !!dd[0]?.querySelector(
            ".prov-locate-box, [data-prov-covered], [data-prov-inspect], [data-prov-pickable]",
          ),
        };
      })
      .catch(() => null);
    if (r) read.set(r.day, r);
  }
  const wrong = [...read.values()].filter((r) => {
    const w = want.get(r.day) ?? { bold: 0, count: 0 };
    return !(
      r.redeemed.startsWith(`${Math.round(w.bold).toLocaleString("en-US")} BOLD`) &&
      (w.count === 0
        ? /none so far|no redemption/
        : new RegExp(`\\b${w.count.toLocaleString("en-US")} redemption`)
      ).test(r.redeemed)
    );
  });
  check(
    `${t}: its readout states the route's day at ${read.size} days`,
    read.size > 0 && wrong.length === 0,
    wrong
      .slice(0, 3)
      .map((r) => `${r.day}: ${r.redeemed}`)
      .join("; "),
  );
  const unmarked = [...read.values()].filter((r) => r.mine !== own.has(r.day));
  check(
    `${t}: the days this Trove was redeemed, and no others, link to its event`,
    unmarked.length === 0,
    unmarked.slice(0, 3).map((r) => r.day),
  );
  if (BASE.includes("localhost"))
    check(
      `${t}: the readout's BOLD is inside a <Prov>`,
      [...read.values()].every((r) => r.prov),
    );
  await openPaneTab(page, "chart");
}

/** Presses Show (the protocol activity panel, `kind` "activity"), its tab in
 *  the pane ("tab") or the charts' button ("charts") inside the page and reads the tip's box on every
 *  animation frame for the next second (ui-jobs 457): its edges against the
 *  panel (the activity section; the chart's frame for the price tip), its
 *  caret and the cursor's x, all from the panel's left. */
function firstFrames(page, kind) {
  return page.evaluate(async (kind) => {
    const q = (s) => document.querySelector(s);
    const btn = q(
      {
        charts: '[data-flows-view-toggle="compact"]',
        activity: '[data-protocol-activity-toggle="hidden"]',
        tab: '[data-pane-head] [data-card-tab="activity"]',
      }[kind],
    );
    if (!btn) return null;
    const read = () => {
      const tip = kind === "charts" ? q("[data-price-heading]") : q("[data-pace-readout]");
      const main = q(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]");
      const bound = kind === "charts" ? main : q("[data-protocol-activity]");
      if (!tip || !bound) return { drawn: false };
      const r = tip.getBoundingClientRect();
      if (getComputedStyle(tip).visibility === "hidden" || r.width === 0 || tip.offsetParent == null)
        return { drawn: false };
      const b = bound.getBoundingClientRect();
      const c = tip.querySelector("i[aria-hidden]")?.getBoundingClientRect();
      const cx = main?.getAttribute("data-flow-lw-cursor-x");
      // The pane's Chart is a card off to the side of the tab's: the plot
      // under the tip has its axis.
      const plot = kind === "tab" ? q("[data-protocol-activity-box]") : main;
      return {
        drawn: true,
        l: r.left - b.left,
        r: r.right - b.left,
        bw: b.width,
        caret: c ? c.left + c.width / 2 - b.left : null,
        cursor: cx && plot ? plot.getBoundingClientRect().left + Number(cx) - b.left : null,
      };
    };
    const out = [];
    btn.click();
    const t0 = performance.now();
    await new Promise((done) => {
      const f = () => {
        out.push({ t: Math.round(performance.now() - t0), ...read() });
        if (performance.now() - t0 < 1000) requestAnimationFrame(f);
        else done();
      };
      requestAnimationFrame(f);
    });
    return out;
  }, kind);
}

/** Every drawn frame inside the panel; the last drawn, its caret on the
 *  cursor (held 8 px in from the tip's ends, as the tip draws it). */
function checkFirstFrames(t, what, frames) {
  if (!check(`${t}: ${what}'s button opens it`, frames != null)) return;
  const drawn = frames.filter((f) => f.drawn);
  const outside = drawn.filter((f) => f.l < -0.5 || f.r > f.bw + 0.5);
  const right = drawn.length ? Math.max(...drawn.map((f) => f.r - f.bw)) : null;
  check(
    `${t}: ${what} stands inside the panel on every frame of the first second (${drawn.length} of ${frames.length} drawn)`,
    drawn.length > 0 && outside.length === 0,
    `${outside.length} outside, from ${drawn[0]?.t ?? "-"} ms; the right edge at most ${right?.toFixed(1)} px past the panel's`,
  );
  const e = drawn[drawn.length - 1];
  // The tip places its caret from its width rounded up, inside its 1 px border.
  const want = e && e.cursor != null ? e.l + Math.max(8, Math.min(Math.ceil(e.r - e.l) - 8, e.cursor - e.l)) : null;
  check(
    `${t}: ${what} ends at the cursor's x`,
    want != null && e.caret != null && Math.abs(e.caret - want) <= 2.5,
    e
      ? `caret ${e.caret?.toFixed(1)}, cursor ${e.cursor?.toFixed(1)}, tip ${e.l.toFixed(1)}–${e.r.toFixed(1)}`
      : "never drawn",
  );
}

/** The level's line of the readout at a stop: its <Prov> blocks. */
async function checkLevelReadout(page, tag, now, r, rows) {
  const lv = await page
    .$eval("[data-liq-readout]", (e) => ({
      day: e.getAttribute("data-liq-day"),
      block: e.getAttribute("data-liq-block"),
      runwayBlock: e.getAttribute("data-runway-block"),
      redeemedBlock: e.getAttribute("data-redeemed-block"),
      redeemedPrice: e.getAttribute("data-redeemed-price"),
      provs: e.querySelectorAll(".prov-locate-box, [data-prov-covered], [data-prov-inspect], [data-prov-pickable]")
        .length,
      text: e.textContent,
    }))
    .catch(() => null);
  const today = Math.floor(Date.now() / 1000 / DAY);
  const day = r.day != null ? Number(r.day) : null;
  if (!lv || lv.day == null) {
    // No level on the day: none is due (before the open, in a gap, after the end).
    const due = day != null && day !== today && levelBlockOn(rows, day, Date.now() / 1000) != null;
    check(`${tag}: stop ${now}, no level where none is due`, !due, lv?.text ?? "no level line");
    return;
  }
  const lday = Number(lv.day);
  const live = lday === today && rows[rows.length - 1].holds;
  const want = live ? "" : String(levelBlockOn(rows, lday, Date.now() / 1000) ?? "");
  check(
    `${tag}: stop ${now}, the level's block is the last holding row's by the day's end`,
    lv.block === want,
    `day ${lday}: readout ${lv.block}, rows ${want}; ${lv.text}`,
  );
  if (lv.runwayBlock != null)
    check(
      `${tag}: stop ${now}, the runway's block is the price's`,
      lv.runwayBlock === (r.block || lv.block),
      `runway ${lv.runwayBlock}, price ${r.block}`,
    );
  if (lv.redeemedBlock != null) {
    const reds = rows.filter((x) => x.redemption && x.redemptionPrice != null && Math.floor(x.ts / DAY) === lday);
    const lastRed = reds[reds.length - 1];
    check(
      `${tag}: stop ${now}, the redemption price is the day's last redemption's, at its block`,
      lastRed != null &&
        String(lastRed.block) === lv.redeemedBlock &&
        near(lastRed.redemptionPrice, Number(lv.redeemedPrice)),
      `readout ${lv.redeemedBlock} ${lv.redeemedPrice}; rows ${lastRed?.block} ${lastRed?.redemptionPrice}`,
    );
  }
  if (BASE.includes("localhost"))
    check(`${tag}: stop ${now}, the level's figures are inside <Prov>s`, lv.provs >= 1, `${lv.provs}`);
}

/** The last stop: the level today, or the close day on a closed Trove. */
async function checkTroveEnd(page, tag, pg, rows, sl) {
  await onPrice(page);
  await sl.focus();
  await page.keyboard.press("End");
  await page.waitForTimeout(250);
  const end = await page
    .$eval("[data-liq-readout]", (e) => ({
      day: e.getAttribute("data-liq-day"),
      value: e.getAttribute("data-liq-value"),
    }))
    .catch(() => null);
  // The card's halves of these checks are retired: the
  // Trove's full page draws no position card, so no "Liquidates at",
  // "Redemption" or queue row is on it to compare. The level's end is checked.
  const today = Math.floor(Date.now() / 1000 / DAY);
  if (pg.noDebt) {
    // An open Trove with no debt: the level draws no point today.
    check(
      `${tag}: with no debt the level has no point today`,
      end == null || Number(end.day) !== today,
      `level ${end?.day} ${end?.value}`,
    );
  } else if (pg.trove === "live" || pg.trove === "redeemed") {
    check(
      `${tag}: the level's last point is today's`,
      end != null && Number(end.day) === today,
      `level ${end?.day} ${end?.value} (${end ? formatLiquidationPrice(Number(end.value)) : "-"})`,
    );
  }
  if (pg.trove === "liquidated" || pg.trove === "closed") {
    // A closed position's chart ends at the close (ruling 14): the last stop
    // reads the close day, plain, under "At close", and the line draws no day
    // after it.
    const liqDay = Math.floor(
      (pg.trove === "liquidated" ? rows.find((r) => r.liquidation) : rows[rows.length - 1]).ts / DAY,
    );
    const close = await page.evaluate(() => {
      const r = document.querySelector("[data-price-readout]");
      const g = document.querySelector("[data-price-line]");
      const days = ["data-price-observed", "data-price-carried"].flatMap((a) =>
        (g?.getAttribute(a) ?? "").split(",").filter(Boolean).map(Number),
      );
      return {
        day: r?.getAttribute("data-price-day"),
        green: /text-green/.test(r?.className ?? ""),
        last: Math.max(...days),
        heading: document.querySelector("[data-flow-date]")?.textContent ?? "",
      };
    });
    check(
      `${tag}: at the last stop the panel reads "At close" on the close day`,
      close.heading.startsWith("At close, ") && dayOfWord(close.heading.slice("At close, ".length)) === liqDay,
      `${close.heading}; close ${liqDay}`,
    );
    check(
      `${tag}: at the last stop the heading reads the close day, and the line ends there`,
      Number(close.day) <= liqDay && !close.green && close.last === liqDay,
      `readout day ${close.day}${close.green ? " (live green)" : ""}, line's last day ${close.last}, liquidation ${liqDay}`,
    );
  }
  // The runway and the redemption price left the chart's readout for the
  // card's "Collateral can fall" and the event cards (heading figures, 14 Oct
  // 2026): the heading states the price and the level alone.
}

/** Under 640px an event's ⋮ stands in its drawer and holds "View on chart",
 *  its hint naming the day: a tap closes the drawer, moves the chart's cursor
 *  to that day and scrolls to the panel. */
async function checkPhoneViewOnChart(page, tag) {
  const row = page.locator("[data-spine-toggle]:visible").nth(1);
  if (!check(`${tag}: 390, a second event row to open`, (await row.count()) > 0)) return;
  await row.scrollIntoViewIfNeeded();
  await row.tap({ position: { x: 20, y: 25 } });
  await page.locator("[data-drawer-menu] button").first().tap();
  const item = page.locator('[data-menu-item="view-chart"]');
  const offered = await item
    .waitFor({ state: "visible", timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!check(`${tag}: 390, the event's ⋮ offers "View on chart"`, offered)) return;
  const want = dayOfWord(/Moves the chart to (.+)$/m.exec(await item.innerText())?.[1] ?? "");
  await item.tap();
  await page.waitForTimeout(2000);
  const heading = (await page.locator("[data-flow-date]").first().textContent()) ?? "";
  const top = await page
    .locator("[data-lifetime-flows-panel]")
    .first()
    .evaluate((el) => Math.round(el.getBoundingClientRect().top));
  const drawers = await page.locator("[data-event-drawer]").count();
  const inView = await page.evaluate((t) => t >= 0 && t < window.innerHeight / 2, top);
  check(
    `${tag}: 390, a tap on it closes the drawer, moves the chart's cursor to that day and shows the panel`,
    want != null && dayOfWord(heading) === want && drawers === 0 && inView,
    `heading "${heading}", day ${want}, drawers ${drawers}, panel top ${top}`,
  );
}

/** The event view (components/shared/event-view.tsx), which a page with a pane
 *  has below 768px: shut on load, over a panel at the foot that holds the
 *  scrubber. A tap on a row selects it and opens the view with the chart's
 *  cursor on its day. There the chart is read alone: a tap or a key shows
 *  another day's values, named on the axis, and moves neither the row nor the
 *  scrubber, and the same day again lets go. The steps go by the list's rows.
 *  Escape closes the how-to-read, then the view. */
async function checkEventView(page, tag, pg, rows) {
  const t = `${tag} event view`;
  await page.locator(EVENT_VIEW).first().waitFor({ state: "attached", timeout: 180_000 });
  // A press before hydration is lost.
  await page.waitForSelector("[data-event-id] [data-spine-toggle]", { timeout: 60_000 });
  await page.waitForTimeout(2500);
  const top = await page.evaluate(() => ({
    view: document.querySelector("[data-event-view]").getAttribute("data-event-view"),
    dock: document.querySelector("[data-event-dock]")?.getAttribute("data-event-dock"),
    ranges: document.querySelectorAll("[data-event-view] [data-pane-slot=chart] [data-flow-range]").length,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  check(
    `${t}: the page opens with the view shut, the panel out and no sideways scroll`,
    top.view === "shut" && top.dock === "out" && top.overflow <= 0,
    JSON.stringify(top),
  );
  if (!check(`${t}: the panel's button opens it`, await openEventView(page))) return;
  const canvas = await page
    .waitForFunction(
      () => {
        const w = document.querySelector("[data-event-view] [data-pane-slot=chart] [data-flow-chart-engine=lw]");
        return w?.querySelector("[data-flow-lw-box] canvas") && Number(w.getAttribute("data-flow-lw-plot-w")) > 0;
      },
      null,
      { timeout: 120_000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!check(`${t}: the chart draws`, canvas)) return;
  await page.waitForTimeout(600);

  // The state of the chart, the row and the panel.
  const read = () =>
    page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const slot = "[data-event-view] [data-pane-slot=chart]";
      const w = q(`${slot} [data-flow-chart-engine=lw]`);
      const sl = q(`${slot} [data-flow-strip-view="chart"]`);
      const b = q(`${slot} [data-flow-lw-box]`).getBoundingClientRect();
      const x = w.getAttribute("data-flow-lw-cursor-x") ?? "";
      const pips = q("[data-event-dock] [data-flow-pips]")?.getBoundingClientRect();
      return {
        view: q("[data-event-view]").getAttribute("data-event-view"),
        fits: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
        x: x === "" ? null : Number(x),
        plotW: Number(w.getAttribute("data-flow-lw-plot-w") || 0),
        day: Number(q(`${slot} [data-flow-lw-cursor-day]`)?.getAttribute("data-flow-lw-cursor-day")),
        now: Number(sl.getAttribute("aria-valuenow")),
        max: Number(sl.getAttribute("aria-valuemax")),
        named: q(`${slot} [data-chart-day]`)?.textContent.trim() ?? "",
        heading: q("[data-pane-heading]")?.textContent.trim() ?? "",
        date: q("[data-flow-date]")?.textContent.trim() ?? "",
        place: q("[data-event-dock] [data-pane-slot=dockPlace]")?.textContent.trim() ?? "",
        row: q("[data-pane-selected]")?.closest("[data-event-id]")?.getAttribute("data-event-id") ?? null,
        card: q("[data-pane-selected]")?.closest("[data-pane-card]")?.getAttribute("data-pane-card") ?? null,
        scrubbers: document.querySelectorAll("[data-flow-marks-strip]").length,
        pips: [...document.querySelectorAll("[data-event-dock] :is([data-flow-bar], [data-flow-mark])")].map((e) => {
          const r = e.getBoundingClientRect();
          return Math.round(r.left + r.width / 2 - pips.left);
        }),
        pipsW: Math.round(pips?.width ?? 0),
      };
    });
  const show = (r) => `stop ${r.now}/${r.max}, x ${r.x} of ${r.plotW}, "${r.named}", ${r.heading}, ${r.date}`;
  const open = await read();
  check(
    `${t}: the chart is whole on the screen, its cursor on the last stop at the plot's right end`,
    open.fits && open.now === open.max && atRight(open),
    show(open),
  );
  check(`${t}: the chart offers no range`, top.ranges === 0, `${top.ranges}`);
  if (!pg.priceOnly)
    check(
      `${t}: one scrubber, in the panel at the foot, spreads its bars and marks over it`,
      open.scrubbers === 1 && open.pips.length > 0 && open.pips.every((x) => x >= -1 && x <= open.pipsW + 1),
      `${open.scrubbers} scrubbers, ${open.pips.length} places over ${open.pipsW}`,
    );

  // The keys walk the days, and the row and the panel stay.
  const still = (a, b) => a.heading === b.heading && a.date === b.date && a.place === b.place && a.card === b.card;
  const sl = page.locator(`${PANE} [data-pane-slot=chart] [data-flow-strip-view="chart"]`).first();
  await sl.focus();
  const key = async (k) => {
    await page.keyboard.press(k);
    await page.waitForTimeout(300);
    return read();
  };
  const home = await key("Home");
  const on = await key("ArrowRight");
  const end = await key("End");
  const last = open.max;
  if (last > 1)
    check(
      `${t}: Home, → and End walk the days, each named, and leave the event where it is`,
      home.now === 0 &&
        on.now === 1 &&
        on.x >= home.x &&
        end.now === last &&
        atRight(end) &&
        home.named !== "" &&
        on.named !== "" &&
        [home, on, end].every((r) => still(open, r)),
      [home, on, end].map(show).join(" → "),
    );

  // A tap on a day, and the same day again.
  const box = await sl.boundingBox();
  const tapAt = { x: Math.round(open.plotW * 0.45), y: Math.round(box.height / 3) };
  await sl.tap({ position: tapAt });
  await page.waitForTimeout(400);
  const tapped = await read();
  // On the cursor's line: the plot can settle by a few pixels after the first.
  await sl.tap({ position: { x: tapped.x, y: tapAt.y } });
  await page.waitForTimeout(400);
  const after = await read();
  check(
    `${t}: a tap shows that day's values, named, and the same day again goes back to the event's`,
    tapped.named !== "" &&
      inPlot(tapped) &&
      Math.abs(tapped.x - tapAt.x) <= open.plotW / 2 / Math.max(1, last) + 6 &&
      still(open, tapped) &&
      after.named === "" &&
      after.now === open.now,
    `${show(tapped)} → ${show(after)}`,
  );

  // The steps go by the list's rows.
  const step = async (dir) => {
    const b = page.locator(`${EVENT_VIEW} [data-flow-step="${dir}"]`);
    if ((await b.getAttribute("aria-disabled")) === "true") return null;
    await b.tap();
    await page.waitForTimeout(900);
    return { ...(await read()), at: await paneRow(page) };
  };
  const a = await step("back");
  const b = a && (await step("back"));
  const c = b && (await step("on"));
  if (
    check(`${t}: ‹ goes to an older event`, a != null && a.heading !== "" && a.card != null, a ? show(a) : "none") &&
    b
  )
    check(
      `${t}: ‹ then › go down the list and back up, the cursor's day with them`,
      b.at.at === a.at.at + 1 && b.day <= a.day && c?.card === a.card && c?.day === a.day && [a, b, c].every(inPlot),
      `${show(a)} → ${show(b)} → ${c ? show(c) : "none"}`,
    );

  // The price chart, under Risk and limits where the page has it there.
  if ((pg.panes ?? "value,price").split(",").includes("price")) {
    const at = await openPriceChart(page);
    const risk = !pg.priceOnly && (await figureTabKeys(page)).includes("risk");
    check(
      `${t}: the price chart stands ${risk ? "under Risk and limits" : "over the tabs"}`,
      at === (risk ? "risk" : "chart"),
      `${at}`,
    );
  }

  // Escape closes the how-to-read alone, then the view.
  const help = page.locator(
    `${EVENT_VIEW} [data-pane-slot=chart] :is([data-flow-help="F7.1"], [data-flow-help="F19.7"]) button`,
  );
  await help.first().tap();
  const words = await page
    .locator(HELP_DIALOG)
    .textContent({ timeout: 5000 })
    .catch(() => "");
  await closeHelp(page);
  const shut = (await page.locator(HELP_DIALOG).count()) === 0;
  const kept = await viewIs(page, "open");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  check(
    `${t}: Escape closes the how-to-read and leaves the view open, and Escape again closes the view`,
    words !== "" && shut && kept && (await viewIs(page, "shut")),
    `help ${words ? "opened" : "did not open"}, ${shut ? "closed" : "left"}, view ${kept ? "kept" : "closed with it"}`,
  );

  // A tap on a row: the fourth, or the last of a shorter list.
  const taps = page.locator("[data-event-id] [data-spine-toggle]:visible");
  const row = taps.nth(Math.max(0, Math.min(3, (await taps.count()) - 1)));
  if (!check(`${t}: an event row to tap`, (await row.count()) > 0)) return;
  await row.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(400);
  const id = await row.evaluate((el) => el.closest("[data-event-id]").getAttribute("data-event-id"));
  await row.tap({ position: { x: 20, y: 25 } });
  await page.waitForTimeout(1500);
  const r = await read();
  const ts = rows?.find((e) => e.id === id)?.ts;
  // A closed position's last day reads "At close, 28 Nov '25", or "Last redemption, …".
  const date = dayOfWord(r.date.replace(/^[^,]+, (?=\d)/, ""));
  const want = ts == null ? date : Math.floor(ts / DAY);
  check(
    `${t}: a tap on a row selects it and opens the view with the cursor on its day`,
    r.view === "open" && r.row === id && want != null && date === want && r.day === want,
    `${show(r)}, day ${r.day} of ${want}, selected ${r.row?.slice(0, 12)} of ${id.slice(0, 12)}`,
  );
  check(`${t}: the view's Close button shuts it`, await closeEventView(page));
}

/** The chart's cursor and window as its data hooks state them. */
const lwState = (page) =>
  page.evaluate(() => {
    const w = document.querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]");
    const sl = document.querySelector(
      ':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-strip-view="chart"]',
    );
    const x = w?.getAttribute("data-flow-lw-cursor-x") ?? "";
    return {
      x: x === "" ? null : Number(x),
      plotW: Number(w?.getAttribute("data-flow-lw-plot-w") || 0),
      from: Number(w?.getAttribute("data-flow-lw-from")),
      to: Number(w?.getAttribute("data-flow-lw-to")),
      now: Number(sl?.getAttribute("aria-valuenow")),
      max: Number(sl?.getAttribute("aria-valuemax")),
      frozen: document.querySelector("[data-flows-combined][data-flow-frozen]") != null,
    };
  });
const atRight = (s) => s.x != null && s.plotW > 0 && s.x >= s.plotW - 4 && s.x <= s.plotW + 1;
const inPlot = (s) => s.x != null && s.plotW > 0 && s.x >= 0 && s.x <= s.plotW + 1;
const lwShow = (s) => `x ${s.x} of ${s.plotW}, stop ${s.now}/${s.max}${s.frozen ? ", frozen" : ""}`;

/** On open (ui-jobs 328 step 4c, the phone's clipped chart): the chart fits
 *  the panel with no page overflow, its window covers the whole life, the
 *  cursor stands on the last stop at the plot's right end, and the events row
 *  spreads its pips over the plot. A day's close inside a grid cell (a cell
 *  longer than a day, a phone's width) once read x 0. */
async function checkLwOpen(page, tag, priceOnly = false) {
  await onChart(page);
  // The value line's hook, once the line is drawn (a model rebuilt over more
  // of the life sets it again).
  if (!priceOnly)
    await page
      .waitForFunction(
        () =>
          document
            .querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-value-line]")
            ?.getAttribute("data-flow-value-line"),
        null,
        { timeout: 30000 },
      )
      .catch(() => {});
  const r = await page.evaluate((priceOnly) => {
    const w = document.querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]");
    const panel = w.closest("[data-flows-combined], [data-event-pane]").getBoundingClientRect();
    const box = w.querySelector("[data-flow-lw-box]").getBoundingClientRect();
    const canv = [...w.querySelectorAll("[data-flow-lw-box] canvas")].map((c) => c.getBoundingClientRect());
    const line = w.querySelector("[data-flow-value-line]")?.getAttribute("data-flow-value-line") ?? "";
    // The price chart alone: its observed days' closes.
    const price = w.querySelector("[data-price-line]");
    const ts = priceOnly
      ? ["data-price-observed", "data-price-carried"].flatMap((a) =>
          (price?.getAttribute(a) ?? "")
            .split(",")
            .filter(Boolean)
            .map((d) => (Number(d) + 1) * 86400),
        )
      : line
          .split(/[|,]/)
          .map((p) => Number(p.split(":")[0]))
          .filter((t) => Number.isFinite(t) && t > 0);
    return {
      fits:
        box.left >= panel.left - 1 &&
        box.right <= panel.right + 1 &&
        canv.length > 0 &&
        canv.every((c) => c.left >= box.left - 1 && c.right <= box.right + 1),
      sizes: `panel ${Math.round(panel.left)}–${Math.round(panel.right)}, box ${Math.round(box.left)}–${Math.round(box.right)}`,
      overflow: document.documentElement.scrollWidth - innerWidth,
      first: ts.length ? Math.min(...ts) : 0,
      last: ts.length ? Math.max(...ts) : 0,
      // Beside a pane the events stand on the scrubber under the chart, as bars
      // and marks; else on the row under the plot.
      ...(w.closest("[data-event-pane]")
        ? (() => {
            const strips = [...document.querySelectorAll("[data-flow-marks-strip]")];
            const row = strips[0]?.querySelector("[data-flow-pips]");
            const left = row?.getBoundingClientRect().left ?? 0;
            const drawn = [...(row?.querySelectorAll("[data-flow-bar], [data-flow-mark]") ?? [])];
            return {
              strips: strips.length,
              pips: [
                ...new Set(
                  drawn.map((e) => {
                    const b = e.getBoundingClientRect();
                    return Math.round(b.left + b.width / 2 - left);
                  }),
                ),
              ],
              rowW: row?.clientWidth ?? 0,
            };
          })()
        : {
            strips: 0,
            pips: [...document.querySelectorAll("[data-flows-combined] [data-flow-pip]")].map((p) =>
              parseFloat(p.style.left),
            ),
            rowW: null,
          }),
    };
  }, priceOnly);
  check(
    `${tag}: the chart fits the panel, no page overflow`,
    r.fits && r.overflow <= 0,
    `${r.sizes}, overflow ${r.overflow}`,
  );
  const s = await lwState(page);
  check(
    `${tag}: the window on open covers the whole life`,
    s.from <= r.first && s.to >= r.last,
    `window ${new Date(s.from * 1000).toISOString().slice(0, 10)}–${new Date(s.to * 1000).toISOString().slice(0, 10)}, life ${new Date(r.first * 1000).toISOString().slice(0, 10)}–${new Date(r.last * 1000).toISOString().slice(0, 10)}`,
  );
  check(
    `${tag}: on open the cursor stands on the last stop, at the plot's right end`,
    s.now === s.max && atRight(s),
    lwShow(s),
  );
  if (priceOnly) return;
  if (r.rowW != null) {
    check(
      `${tag}: one scrubber stands under the chart, as wide as its plot`,
      r.strips === 1 && r.rowW > 0 && Math.abs(r.rowW - s.plotW) <= 1,
      `${r.strips} scrubbers, ${r.rowW} wide, plot ${s.plotW}`,
    );
    check(
      `${tag}: the scrubber spreads its bars and marks over the plot`,
      r.pips.length > 1 && r.pips.every((x) => x >= -1 && x <= r.rowW + 1),
      `${r.pips.length} places`,
    );
    return;
  }
  check(
    `${tag}: the events row spreads its pips over the plot`,
    r.pips.length > 1 && r.pips.every((x) => x >= -1 && x <= s.plotW + 1) && r.pips.filter((x) => x <= 1).length <= 1,
    `${r.pips.length} pips, ${r.pips.filter((x) => x <= 1).length} at x 0`,
  );
}

/** The dotted value line's tip held steady (ui-jobs 451): a pointer moved
 *  along a dotted stretch keeps one tip open, with no hide and show between
 *  steps. The stretch is the longest run of tip-opening points on a coarse
 *  grid, across or down (a steep stretch runs down), walked in 2px steps
 *  from its first point that holds the tip until the tip closes; it must
 *  hold for 6px and not reopen. Desktop only, on a page whose value line
 *  has a dotted stretch. */
async function checkOldTipSteady(page, tag) {
  await onChart(page);
  if ((await page.locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-old-line]").count()) === 0)
    return;
  await page
    .locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-range="All"]')
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(600);
  const box = page.locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-lw-box]").first();
  await box.evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 200));
  await page.waitForTimeout(300);
  const b = await box.boundingBox();
  const plotW = Number(
    await page
      .locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]")
      .first()
      .getAttribute("data-flow-lw-plot-w"),
  );
  const tipOpen = () =>
    page.evaluate(
      () => document.querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-old-tip]") != null,
    );
  const DX = 12;
  const DY = 4;
  const xs = [];
  for (let x = b.x + 8; x < b.x + plotW - 4; x += DX) xs.push(x);
  const ys = [];
  for (let y = b.y + 8; y < b.y + b.height * 0.6; y += DY) ys.push(y);
  const hit = ys.map(() => new Array(xs.length).fill(false));
  for (let r = 0; r < ys.length; r++) {
    // Off the chart between rows, so a tip outlasting the last row's end
    // is gone before the next row starts.
    await page.mouse.move(b.x + b.width / 2, b.y - 40);
    await page.waitForTimeout(200);
    for (let q = 0; q < xs.length; q++) {
      await page.mouse.move(xs[q], ys[r]);
      hit[r][q] = await tipOpen();
    }
  }
  // The longest run, in pixels, across a row or down a column.
  let walk = null;
  const take = (len, from, to) => {
    if (len > 0 && (!walk || len > walk.len)) walk = { len, from, to };
  };
  for (let r = 0; r < ys.length; r++)
    for (let q = 0, run = 0; q < xs.length; q++) {
      run = hit[r][q] ? run + 1 : 0;
      if (run > 1) take(DX * (run - 1), { x: xs[q - run + 1], y: ys[r] }, { x: xs[q], y: ys[r] });
    }
  for (let q = 0; q < xs.length; q++)
    for (let r = 0, run = 0; r < ys.length; r++) {
      run = hit[r][q] ? run + 1 : 0;
      if (run > 1) take(DY * (run - 1), { x: xs[q], y: ys[r - run + 1] }, { x: xs[q], y: ys[r] });
    }
  if (!walk) {
    // A dotted piece shorter than a cell is not drawn at this zoom: nothing to point at.
    if (!hit.some((row) => row.includes(true))) {
      console.log(
        `NOTE  ${tag}: no dotted stretch drawn at All on a ${DX}×${DY}px grid; the steady-tip walk is skipped`,
      );
      return;
    }
    check(
      `${tag}: a pointer on the dotted value line opens its tip over a run of neighbouring points`,
      false,
      "only lone grid points opened it",
    );
    return;
  }
  // The first 120px: a longer run can cross an event day, where the dotted
  // line breaks.
  if (walk.len > 120) {
    const f = 120 / walk.len;
    walk = {
      len: 120,
      from: walk.from,
      to: { x: walk.from.x + f * (walk.to.x - walk.from.x), y: walk.from.y + f * (walk.to.y - walk.from.y) },
    };
  }
  // The grid moved faster than the tip's leave delay, so a hit can be the
  // tip outlasting the pointer: the walk starts at the first point along the
  // run that holds the tip once the delay has run out.
  // Each point is tried as found and a few pixels to either side of the
  // run (a steep stretch slants off a column of the grid).
  const sideways = walk.from.y === walk.to.y ? { x: 0, y: 1 } : { x: 1, y: 0 };
  let held = false;
  for (let i = 0; !held && (i === 0 || walk.len > 0); i++) {
    const f = i === 0 ? 0 : Math.min(1, 4 / walk.len);
    const at = { x: walk.from.x + f * (walk.to.x - walk.from.x), y: walk.from.y + f * (walk.to.y - walk.from.y) };
    walk.len = walk.len * (1 - f);
    for (const off of [0, -4, 4, -8, 8]) {
      const o = { x: at.x + off * sideways.x, y: at.y + off * sideways.y };
      await page.mouse.move(o.x, o.y);
      await page.waitForTimeout(250);
      if (await tipOpen()) {
        held = true;
        walk.from = o;
        walk.to = { x: walk.to.x + off * sideways.x, y: walk.to.y + off * sideways.y };
        break;
      }
    }
    if (!held) walk.from = at;
  }
  if (!held) {
    check(`${tag}: a pointer on the dotted value line opens its tip`, false, "no point along the run held it");
    return;
  }
  // Every mount and unmount of the tip, between steps too.
  await page.evaluate(() => {
    const host = document.querySelector(
      ":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]",
    );
    window.__oldTipLog = [];
    window.__oldTipObs?.disconnect();
    window.__oldTipObs = new MutationObserver((ms) => {
      for (const m of ms) {
        for (const n of m.addedNodes)
          if (n.nodeType === 1 && n.hasAttribute("data-flow-old-tip")) window.__oldTipLog.push("show");
        for (const n of m.removedNodes)
          if (n.nodeType === 1 && n.hasAttribute("data-flow-old-tip")) window.__oldTipLog.push("hide");
      }
    });
    window.__oldTipObs.observe(host, { childList: true, subtree: true });
  });
  // Two-pixel steps from one end of the run on, until the tip closes: the
  // coarse grid can bridge a short solid piece between two dotted ones
  // (the tip outlasts the pointer by a moment), so the walk ends where the
  // line's dotted stretch does. Across, the pointer follows the line's
  // height, read from the tip, which stands 10px over the point of the
  // line nearest the pointer.
  const across = walk.from.y === walk.to.y;
  const lineY = () =>
    page.evaluate(() => {
      const t = document.querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-old-tip]");
      return t ? t.getBoundingClientRect().bottom + 10 : null;
    });
  const steps = Math.min(150, Math.floor(walk.len / 2));
  let open = 0;
  let y = walk.from.y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!across) y = walk.from.y + t * (walk.to.y - walk.from.y);
    await page.mouse.move(walk.from.x + t * (walk.to.x - walk.from.x), y);
    await page.waitForTimeout(16);
    if (!(await tipOpen())) break;
    open++;
    if (across) y = (await lineY()) ?? y;
  }
  const log = await page.evaluate(() => {
    window.__oldTipObs?.disconnect();
    return window.__oldTipLog;
  });
  await page.mouse.move(b.x + b.width / 2, b.y - 40);
  // The tip was open at the start: a show is a reopen. The walk holds it
  // for 6px at least, and a close ends the walk.
  check(
    `${tag}: a pointer moved along the dotted value line keeps one tip open, with no hide and show`,
    open >= 3 && !log.includes("show") && log.filter((e) => e === "hide").length <= 1,
    `${across ? "across" : "down"}: held ${2 * open}px of a ${Math.round(walk.len)}px run (${open}/${steps} steps), tip events: ${log.slice(0, 8).join(",") || "none"}${log.length > 8 ? ` (+${log.length - 8})` : ""}`,
  );
}

/** The wheel on a position page (Miles, 26 Oct 2026): over the chart it
 *  scrolls the page and leaves the window; Ctrl with the wheel (a trackpad's
 *  pinch arrives so) zooms about the pointer and leaves the page; a sideways
 *  swipe pans the zoomed window. Desktop only: a phone has no wheel. */
async function checkLwWheel(page, tag) {
  await onChart(page);
  await page
    .locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-range="All"]')
    .first()
    .click()
    .catch(() => {});
  await page.waitForTimeout(600);
  const box = page.locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-lw-box]").first();
  // The chart in the viewport's upper half, so the page has room to scroll.
  // In a pane it stands where the page docks: scrolled further down a short
  // list, the strip covers its top.
  const place = async () => {
    await box.evaluate((el) => {
      const dock = el.closest("[data-event-pane]") && document.querySelector("[data-pane-dock]");
      window.scrollTo(
        0,
        window.scrollY + (dock ? dock.getBoundingClientRect().top : el.getBoundingClientRect().top - 160),
      );
    });
    await page.waitForTimeout(300);
    // Beside a pane the docked strip covers the chart's top at the foot of a
    // short list: back up until the point the pointer takes is the chart's.
    for (let i = 0; i < 8; i++) {
      const clear = await box.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width * 0.5, b.y + Math.min(40, b.height / 3)));
      });
      if (clear) break;
      await page.evaluate(() => window.scrollBy(0, -80));
      await page.waitForTimeout(150);
    }
  };
  await place();
  const over = async () => {
    const b = await box.boundingBox();
    await page.mouse.move(b.x + b.width * 0.5, b.y + Math.min(40, b.height / 3));
  };
  const at = async () => ({ y: await page.evaluate(() => window.scrollY), ...(await lwState(page)) });
  await over();
  const a = await at();
  // A short page (a one-day life) may have no room left below: the wheel
  // scrolls it up instead.
  const down = await page.evaluate(() => window.scrollY + innerHeight < document.documentElement.scrollHeight - 2);
  await page.mouse.wheel(0, down ? 240 : -240);
  await page.waitForTimeout(700);
  const b = await at();
  check(
    `${tag}: the wheel over the chart scrolls the page and leaves the window`,
    (down ? b.y > a.y : b.y < a.y) && b.from === a.from && b.to === a.to,
    `scroll ${a.y} → ${b.y}, window ${a.to - a.from} → ${b.to - b.from} s`,
  );
  // The wheel moved the chart up the viewport: back under the pointer.
  await place();
  await over();
  const c = await at();
  await page.keyboard.down("Control");
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(40);
  }
  await page.keyboard.up("Control");
  await page.waitForTimeout(900);
  const d = await at();
  check(
    `${tag}: Ctrl with the wheel zooms the chart and leaves the page`,
    d.y === c.y && d.to - d.from < (c.to - c.from) * 0.9,
    `scroll ${c.y} → ${d.y}, window ${c.to - c.from} → ${d.to - d.from} s`,
  );
  await page.waitForTimeout(300);
  for (let i = 0; i < 3; i++) {
    await page.mouse.wheel(-120, 0);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(900);
  const e = await at();
  check(
    `${tag}: a sideways swipe pans the zoomed window and leaves the page`,
    e.y === d.y && e.from < d.from && Math.abs(e.to - e.from - (d.to - d.from)) <= (d.to - d.from) * 0.05,
    `scroll ${d.y} → ${e.y}, from ${d.from} → ${e.from}`,
  );
  await page.locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-range="All"]').first().click();
  await page.waitForTimeout(600);
}

/** The health view's older days (ruling 15): drawn as a second, dotted
 *  series, which meets the solid line on each day the two touch. */
async function checkHealthDotted(page, tag) {
  const h = await page.$eval("[data-price-line]", (g) => ({
    key: g.getAttribute("data-price-line"),
    dotted: (g.getAttribute("data-price-dotted") ?? "").split(",").filter(Boolean).length,
    dottedDays: (g.getAttribute("data-price-dotted") ?? "").split(",").filter(Boolean).map(Number),
    meets: g.getAttribute("data-price-meets") ?? "",
  }));
  if (h.key !== "health" || h.dotted === 0) return;
  const [met, days] = h.meets.split("/").map(Number);
  check(
    `${tag}: the health view's older days are a dotted series that meets the solid one`,
    days > 0 && met === days,
    `${h.dotted} dotted vertices; meets ${h.meets}`,
  );
}

/** The price chart alone draws no steps: Home and End on its slider put the
 *  cursor on the first stop in the plot and the last at the right end. */
async function checkLwKeys(page, tag) {
  await onChart(page);
  const sl = page.locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-strip-view="chart"]').first();
  await sl.focus();
  await page.keyboard.press("Home");
  await page.waitForTimeout(400);
  const a = await lwState(page);
  await page.keyboard.press("End");
  await page.waitForTimeout(400);
  const e = await lwState(page);
  check(
    `${tag}: Home puts the cursor on the first stop in the plot, End on the last at the right end`,
    a.now === 0 && inPlot(a) && a.x < e.x && e.now === e.max && atRight(e),
    `${lwShow(a)} → ${lwShow(e)}`,
  );
}

/** A press lands on the day under it (ui-jobs 452): at 7D, a click on a
 *  day's centre puts the cursor on that day (every day is a stop, at any
 *  zoom); an arrow steps one day. ⏭ then brings the cursor back to the end. */
async function checkLwClick(page, tag) {
  await onChart(page);
  const t = `${tag} 7D`;
  const r7 = page.locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-range="7D"]').first();
  if ((await r7.count()) === 0) return;
  await r7.click();
  await page.waitForTimeout(900);
  const box = page.locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-lw-box]").first();
  await box.scrollIntoViewIfNeeded();
  const s = await lwState(page);
  const cursorDay = () =>
    page.evaluate(() =>
      Number(
        document
          .querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-lw-cursor-day]")
          ?.getAttribute("data-flow-lw-cursor-day"),
      ),
    );
  const d0 = Math.ceil(s.from / DAY);
  const d1 = Math.floor(s.to / DAY) - 1;
  const days = [...new Set([0.1, 0.3, 0.5, 0.7, 0.9].map((f) => Math.round(d0 + (d1 - d0) * f)))];
  const off = [];
  let n = 0;
  for (const day of days) {
    const xs = await box.evaluate((el, d) => el.flowDayX?.(d) ?? null, day);
    // Beside a pane a press scrolls the page to its day, and can take the plot
    // out of view.
    await box.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const bb = await box.boundingBox();
    if (!xs || xs[0] == null || xs[1] == null || !bb) continue;
    const x = bb.x + (xs[0] + xs[1]) / 2;
    // The lowest place in the plot the pane shows: its foot can cover the rest.
    const y = await box.evaluate(
      (el, [x, low, top]) => {
        for (let at = low; at > top; at -= 12) if (el.contains(document.elementFromPoint(x, at))) return at;
        return null;
      },
      [x, bb.y + bb.height - 36, bb.y],
    );
    if (y == null) {
      off.push(`${day} is out of reach`);
      continue;
    }
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
    const got = await cursorDay();
    n++;
    if (got !== day) off.push(`${day} → ${got}`);
  }
  check(
    `${t}: a click on a day's centre puts the cursor on that day (${n} days)`,
    n > 0 && off.length === 0,
    off.join("; "),
  );
  const sl = page.locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-strip-view="chart"]').first();
  await sl.focus();
  const a = await cursorDay();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(200);
  const b = await cursorDay();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  const c = await cursorDay();
  check(`${t}: an arrow steps one day`, b === a - 1 && c === a, `${a} ← ${b} → ${c}`);
  // The price chart alone has no steps: End takes the cursor back.
  const end = page.locator(':is([data-flows-combined], [data-event-pane]) [data-flow-step="on"]').first();
  if (await end.isVisible()) {
    if (await end.isEnabled()) await end.click(TO_END);
  } else await page.keyboard.press("End");
  await page.locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-range="All"]').first().click();
  await page.waitForTimeout(800);
}

/** The rows of the timeline and the one selected, by place from the top; -1
 *  while the cursor is on today, over them all. */
/** The selected row and its neighbours. The list draws the rows near the window
 *  alone, so a row's place among the drawn ones moves as the page scrolls. */
const paneRow = (page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-pane-card]")];
    const at = rows.findIndex((r) => r.matches("[data-pane-selected]") || r.querySelector("[data-pane-selected]"));
    const name = (r) => r?.dataset.paneCard ?? null;
    return { at, n: rows.length, id: name(rows[at]), above: name(rows[at - 1]), below: name(rows[at + 1]) };
  });

/** The steps on a page with a pane, at All and zoomed to 30D: they go by the
 *  list's rows, so two presses on one day leave the cursor where it is and
 *  move the row selected. ⏮ selects the oldest row, its day the first stop,
 *  or a closed group's last day; each › the row above; ⏭ goes to the last stop
 *  at the plot's right end; each ‹ the row below; a press on the chart moves the cursor, freezing nothing. */
async function checkPaneSteps(page, tag, touch) {
  await onChart(page);
  const settled = async () => {
    // The list glides to the row, and a busy machine leaves gaps of over
    // 200 ms between its frames: read once the page has stood still for 600 ms.
    let last = "";
    for (let i = 0, same = 0; i < 40 && same < 3; i++) {
      await page.waitForTimeout(200);
      const y = await page.evaluate(() => Math.round(window.scrollY));
      const now = JSON.stringify([await lwState(page), await paneRow(page), y]);
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return { ...(await lwState(page)), row: await paneRow(page), y: await page.evaluate(() => window.scrollY) };
  };
  const press = async (sel, o) => {
    const el = page.locator(`:is([data-flows-combined], [data-event-pane]) ${sel}`).first();
    // A step with nothing further that way is dimmed, and its click would wait.
    if (await el.isEnabled()) await el.click(o);
    return settled();
  };
  const show = (s) => `${lwShow(s)}, row ${s.row.at + 1} of ${s.row.n}`;
  const PREV = '[data-flow-step="back"]';
  const NEXT = '[data-flow-step="on"]';
  for (const z of ["All", "30D"]) {
    const t = `${tag} ${z}`;
    const range = page.locator(`${PANE} [data-flow-range="${z}"]`).first();
    if (!check(`${t}: the pane offers the range`, (await range.count()) > 0)) continue;
    await range.click();
    await page.waitForTimeout(600);
    const a = await press(PREV, TO_END);
    // A closed group stands at its last event's day, which its dates end on;
    // its first is then the first stop.
    const stood = await page.evaluate((pane) => {
      const q = (s) => document.querySelector(`${pane} ${s}`);
      return {
        word: q("[data-pane-place] [data-flow-cursor-word]")?.textContent.trim() ?? "",
        day: Number(q("[data-pane-slot=chart] [data-flow-lw-cursor-day]")?.getAttribute("data-flow-lw-cursor-day")),
      };
    }, PANE);
    const span = daysOfSpan(stood.word);
    const onOldest = span ? stood.day === span[1] && a.now === span[1] - span[0] : a.now === 0;
    check(
      `${t}: ⏮ selects the oldest row and puts the cursor on the first stop, or a group's last day, in the plot`,
      onOldest && inPlot(a) && a.row.n > 1 && a.row.at === a.row.n - 1,
      `${show(a)}, ${stood.word}`,
    );
    // Up the list until the day changes, a row a press.
    let b = a;
    const walked = [];
    while (b.now === a.now && b.row.at > 0) {
      const was = b;
      b = await press(NEXT);
      walked.push(b.row.id != null && b.row.id === was.row.above && b.now >= was.now && inPlot(b));
      if (!walked.at(-1)) break;
    }
    check(
      `${t}: each › selects the row above, and the cursor moves right with its day, in the plot`,
      walked.length > 0 &&
        walked.every(Boolean) &&
        b.now > a.now &&
        /* zoomed, the window follows the cursor */ (z !== "All" || b.x >= a.x),
      `${walked.length} presses, ${show(a)} → ${show(b)}`,
    );
    const e = await press(NEXT, TO_END);
    check(`${t}: ⏭ puts the cursor on the last stop, at the plot's right end`, e.now === e.max && atRight(e), show(e));
    // Down the list until the day changes. ⏭ stands over the newest row, so
    // the first ‹ comes down onto it: on a closed life its day is the last stop.
    let p = e;
    const back = [];
    while (p.now === e.now && p.row.at < p.row.n - 1) {
      const was = p;
      p = await press(PREV);
      const onto = back.length === 0 && p.row.at === 0 && p.y > was.y;
      back.push((onto || (p.row.id != null && p.row.id === was.row.below)) && p.now <= was.now && inPlot(p));
      if (!back.at(-1)) break;
    }
    check(
      `${t}: each ‹ selects the row below, and the cursor moves left with its day, in the plot`,
      back.length > 0 && back.every(Boolean) && p.now < e.now && p.x <= e.x,
      `${back.length} presses, ${show(e)} → ${show(p)}`,
    );
    const sl = page.locator(`${PANE} [data-flow-strip-view="chart"]`).first();
    const box = await sl.boundingBox();
    const at = { x: Math.round(p.plotW * 0.3), y: Math.min(40, Math.round((box?.height ?? 80) / 3)) };
    if (touch) await sl.tap({ position: at });
    else await sl.click({ position: at });
    const f = await settled();
    const fe = await press(NEXT, TO_END);
    check(
      `${t}: a tap moves the cursor without freezing it; ⏭ brings it to the right end`,
      !f.frozen && f.now < f.max && f.now !== p.now && inPlot(f) && !fe.frozen && fe.now === fe.max && atRight(fe),
      `${show(p)} → ${show(f)} → ${show(fe)}`,
    );
  }
  await page.locator(`${PANE} [data-flow-range="All"]`).first().click();
  await page.waitForTimeout(600);
}

/** The steps (⏮ ‹ › ⏭), at All and zoomed to 30D, frozen and not: ⏭ puts the
 *  cursor on the last stop at the plot's right end and releases a freeze;
 *  every step leaves the cursor in the plot, in order. */
async function checkLwSteps(page, tag, touch) {
  const press = async (sel, o) => {
    const el = page.locator(`:is([data-flows-combined], [data-event-pane]) ${sel}`).first();
    // A step with nothing further that way is dimmed, and its click would wait.
    if (await el.isEnabled()) await el.click(o);
    await page.waitForTimeout(500);
    return lwState(page);
  };
  const PREV = '[data-flow-step="back"]';
  const NEXT = '[data-flow-step="on"]';
  const freeze = async () => {
    const sl = page
      .locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-strip-view="chart"]')
      .first();
    const b = await sl.boundingBox();
    const s = await lwState(page);
    const at = { x: Math.round(s.plotW * 0.5), y: Math.min(40, Math.round((b?.height ?? 80) / 3)) };
    if (touch) await sl.tap({ position: at });
    else await sl.click({ position: at });
    await page.waitForTimeout(500);
    return lwState(page);
  };
  // A page that ties the chart to its timeline (Sync to chart) freezes on a tap.
  const tied = (await page.locator("[data-flow-sync]").count()) > 0;
  const zooms =
    (await page.locator(':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-range="30D"]').count()) > 0
      ? ["All", "30D"]
      : ["All"];
  for (const z of zooms) {
    if (z !== "All") await press(`[data-flow-range="${z}"]`);
    const t = `${tag} ${z}`;
    const a = await press(PREV, TO_END);
    check(`${t}: ⏮ puts the cursor on the first stop, in the plot`, a.now === 0 && inPlot(a), lwShow(a));
    const b = await press(NEXT);
    check(`${t}: › moves the cursor right, in the plot`, b.now > a.now && inPlot(b) && b.x >= a.x, lwShow(b));
    const e = await press(NEXT, TO_END);
    check(
      `${t}: ⏭ puts the cursor on the last stop, at the plot's right end`,
      e.now === e.max && atRight(e),
      lwShow(e),
    );
    const p = await press(PREV);
    check(`${t}: ‹ moves the cursor left, in the plot`, p.now < e.now && inPlot(p) && p.x <= e.x, lwShow(p));
    const f = await freeze();
    const fe = await press(NEXT, TO_END);
    if (tied)
      check(
        `${t}: ⏭ from a frozen cursor releases it on the last stop, at the right end`,
        f.frozen && !fe.frozen && fe.now === fe.max && atRight(fe),
        `${lwShow(f)} → ${lwShow(fe)}`,
      );
    else
      check(
        `${t}: a tap moves the cursor without freezing it; ⏭ brings it to the right end`,
        !f.frozen && f.now < f.max && inPlot(f) && !fe.frozen && fe.now === fe.max && atRight(fe),
        `${lwShow(f)} → ${lwShow(fe)}`,
      );
  }
  if (zooms.length > 1) await press('[data-flow-range="All"]');
}

// A page on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped.
const selected = PAGES.filter((p) => !only || only.test(p.id));
const paused = selected.filter((p) => !shownRoute(p.path));
if (paused.length)
  console.log(pausedReason(`skipped ${paused.length} fixture(s) (${paused.map((p) => p.id).join(", ")})`));
if (selected.length && selected.length === paused.length) {
  console.log("INCOMPLETE — every selected fixture is on a paused chain (PAUSED_CHAINS)");
  process.exit(2);
}

const browser = await chromium.launch();

for (const pg of selected.filter((p) => shownRoute(p.path))) {
  for (const width of [1280, 390]) {
    const tag = `${pg.id} @${width}`;
    // One page at a time, 2 s apart: the chain overlays share a free-tier
    // RPC key capped at 500 credits a second.
    await new Promise((r) => setTimeout(r, 2000));
    const ctx = await browser.newContext({
      viewport: { width, height: 1000 },
      hasTouch: width < 640,
      isMobile: width < 640,
    });
    // The Lifetime flows panel open: collapsed (the default) it draws the
    // events row alone.
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem("rails-flows-view-v1", "full");
      } catch {}
    });
    const page = await ctx.newPage();
    // The page's /api calls, counted apart before and after the liquidation
    // button is pressed: opening stays within OPEN_API_MAX, and a press may
    // start up to PRESS_API_MAX more (its HEALTH_READS_MAX blocks, 12 a request).
    const apiCalls = { open: 0, press: 0 };
    // Every press of the button while it asks is marked, whichever check
    // makes it: the page reports the click before its reads start.
    await page.exposeBinding("__railsLevelPressed", () => pressed.add(page));
    await page.addInitScript(() => {
      document.addEventListener(
        "click",
        (e) => {
          const t = e.target instanceof Element ? e.target.closest("[data-flow-level-toggle]") : null;
          if (t?.getAttribute("data-flow-level-toggle") === "ask") window.__railsLevelPressed?.();
        },
        true,
      );
    });
    page.on("request", (r) => {
      if (new URL(r.url()).pathname.startsWith("/api/")) apiCalls[pressed.has(page) ? "press" : "open"]++;
    });
    // Reads at a block (`block=` or `blocks=`): the 1280 view keeps every
    // answer, and at 390 a press is answered from them, so the chain is read
    // once a fixture (manager, 25 Dec 2026). The 390 view's opening reads go
    // to the page as before; a press's block with no saved answer is answered
    // null and named in the check below.
    const saved = (savedReads[pg.id] ??= new Map());
    const replay = { served: 0, missing: [] };
    // The bodies still being read when the view ends, awaited before it closes.
    const keeping = [];
    if (width >= 640) {
      page.on("response", (r) => {
        const u = new URL(r.url());
        if (!u.pathname.startsWith("/api/") || !r.ok() || !isBlockRead(u)) return;
        keeping.push(
          r
            .json()
            .then((body) => keepAnswers(saved, u, body))
            .catch(() => {}),
        );
      });
    } else {
      await page.route(
        (url) => url.pathname.startsWith("/api/") && isBlockRead(url),
        async (route) => {
          const u = new URL(route.request().url());
          const { body, served, missing } = answerFrom(saved, u);
          // An opening read the 1280 view did not make goes to the page. A
          // press is marked by the click, so a read whose answers are all
          // saved is served from them whichever side of the mark it falls.
          if (!pressed.has(page) && missing.length > 0) return route.continue();
          replay.served += served;
          replay.missing.push(...missing);
          await route.fulfill({
            status: body == null ? 404 : 200,
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        },
      );
    }
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let body = null;
    page.on("response", async (r) => {
      const u = new URL(r.url());
      if (!pg.answer || u.pathname !== pg.answer || !r.ok()) return;
      try {
        body = await r.json();
      } catch {}
    });
    await page.goto(`${BASE}${pg.path}`, { waitUntil: "domcontentloaded", timeout: 240000 });
    if (width < 768 && drawsPane(pg.path)) {
      const rows = pg.trove ? await troveRows(pg.path) : pg.paceFork ? await forkRows(pg.path, pg.paceFork) : null;
      await checkEventView(page, tag, pg, rows).catch((e) =>
        check(`${tag} event view: the checks ran to the end`, false, e.message.split("\n")[0]),
      );
      check(`${tag}: console clean`, errors.length === 0, errors.slice(0, 3).join(" | "));
      await ctx.close();
      continue;
    }
    await page
      .waitForSelector(
        ":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-strip] svg, :is([data-flows-combined], [data-pane-slot=chart]) [data-flow-lw-box] canvas",
        {
          timeout: 180000,
        },
      )
      .catch(() => {});
    // On the new engine, the canvas: the library loads after the panel, and
    // the panel's own icons are svgs too.
    if (
      (await page.locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]").count()) > 0
    )
      await page
        .waitForFunction(
          () =>
            document.querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-lw-box] canvas") &&
            (document
              .querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-value-line]")
              ?.getAttribute("data-flow-value-line") ||
              document.querySelector('[data-flows-combined="price"] [data-price-line]')),
          null,
          { timeout: 120000 },
        )
        .catch(() => {});
    await page.waitForTimeout(2500);
    if (
      drawsPane(pg.path) &&
      !check(`${tag}: the page stands a pane beside its timeline`, (await page.locator(PANE).count()) > 0)
    ) {
      await ctx.close();
      continue;
    }
    if (await inPane(page)) {
      const shown = await openPaneTab(page, "chart");
      check(`${tag}: the Chart tab shows the chart`, shown);
      await page
        .waitForFunction(
          (PANE) =>
            document.querySelector(`${PANE} [data-flow-lw-box] canvas`) &&
            Number(document.querySelector(`${PANE} [data-flow-chart-engine=lw]`)?.getAttribute("data-flow-lw-plot-w")) >
              0,
          PANE,
          { timeout: 30000 },
        )
        .catch(() => {});
      await page.waitForTimeout(600);
    }
    // The health view lands once its position-state reads have, and redraws
    // the price pane: every check below waits for it.
    // Beside a pane it is read once asked for, after the checks of the chart
    // as it opens.
    const asks = !!pg.health && (await inPane(page));
    if (pg.health && !asks) await waitForHealth(page, healthView(pg).label);
    if (pg.alchemix && (await inPane(page))) await askThreshold(page, tag, pg);
    if (pg.ratio) await waitForHealth(page, pg.ratio.label);
    if (pg.band && !(await inPane(page))) await waitForHealth(page, "Health");
    // The protocol activity panel lands with its own read; beside a pane it
    // is read once its tab is chosen (checkPace).
    if (pg.pace && !(await inPane(page)))
      await page.waitForSelector("[data-flow-pace]", { state: "attached", timeout: 60000 }).catch(() => {});
    // The drawn strips name their views; the chart names its panes. Beside a
    // pane the price chart stands in Risk where the family has that tab.
    const views = await page.$$eval(":is([data-flows-combined], [data-event-pane]) [data-flow-strip]", (els) =>
      els.flatMap((e) =>
        e.getAttribute("data-flow-strip-view") === "chart"
          ? (e.querySelector("[data-flow-chart-panes]")?.getAttribute("data-flow-chart-panes") ?? "").split(",")
          : [e.getAttribute("data-flow-strip-view")],
      ),
    );
    const panes = pg.panes ?? "value,price";
    if (!check(`${tag}: the chart's panes stand stacked (${panes})`, views.join() === panes, views.join())) {
      await ctx.close();
      continue;
    }
    if ((await inPane(page)) && panes.split(",").includes("price")) {
      const at = await page.$$eval(`${PANE} [data-flow-chart-panes$="price"]`, (els) =>
        els.map((e) => e.closest("[data-pane-slot]")?.getAttribute("data-pane-slot")),
      );
      // A one-day life has the price alone, in Chart.
      const risk = !pg.priceOnly && (await figureTabKeys(page)).includes("risk");
      check(
        `${tag}: the price chart stands ${risk ? "under Figures' Risk and limits" : "in Chart"}`,
        at.join() === (risk ? "risk" : "chart"),
        at.join(),
      );
    }
    const lw =
      (await page.locator(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-chart-engine=lw]").count()) >
      0;
    if (lw) {
      // No logo or notice on the chart (Miles, 26 Oct 2026): the attribution
      // is the site footer's, and beside a pane the notice under the timeline
      // (event-pane.tsx `data-lw-attribution="pane"`).
      const drawn = await page.evaluate(() => ({
        canvases: document.querySelectorAll("[data-flow-lw-box] canvas").length,
        notice: document.querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-lw-notice]") != null,
        logo: document.querySelector('[data-flow-lw-box] a[href*="tradingview"]') != null,
      }));
      check(
        `${tag}: the chart draws on Lightweight Charts with its time axis, no logo or notice on it`,
        drawn.canvases > 0 && !drawn.notice && !drawn.logo,
        JSON.stringify(drawn),
      );
      // Beside a pane a scroll moves the cursor: the chart is read where the
      // page opened.
      if (!(await inPane(page)))
        await page.locator("[data-flows-combined] [data-flow-chart-engine=lw]").scrollIntoViewIfNeeded();
      await checkLwOpen(page, tag, pg.priceOnly);
      if (width >= 640) await checkOldTipSteady(page, tag);
    }
    const asked = !asks || (await askLevels(page, tag, pg));
    if (pg.unit || pg.valueLine) await checkValueUnit(page, tag, pg);
    if (pg.lwOnly) {
      if (!check(`${tag}: the chart draws on Lightweight Charts`, lw)) {
        await ctx.close();
        continue;
      }
      if (pg.priceOnly) await checkLwKeys(page, tag);
      else await ((await inPane(page)) ? checkPaneSteps : checkLwSteps)(page, tag, width < 640);
      await checkLwClick(page, tag);
      if (width >= 640) await checkLwWheel(page, tag);
      if (pg.health) await checkHealthAlone(page, tag, pg);
      if (pg.ratio) await checkRatio(page, tag, pg);
      if (pg.v1) await checkV1Level(page, tag, pg);
      if (pg.level) await checkLevelView(page, tag, pg);
      if (pg.share) await checkShareLine(page, tag);
      if (pg.family) await checkFamilyLine(page, tag, pg);
      if (pg.alchemix) await checkAlchemixShare(page, tag, pg);
      if (pg.band) await checkBand(page, tag, pg, width);
      if (pg.changes) await checkChanges(page, tag, pg, width);
      if (pg.noChanges) await checkNoChanges(page, tag);
      if (pg.changes || pg.noChanges) await checkChangeRows(page, tag, pg, width);
      if (pg.feed) await checkFeedChanges(page, tag, pg);
      if (pg.phoneMenu && width < 640) await checkPhoneViewOnChart(page, tag);
      if (pg.paceFork && pg.pace) {
        const fr = await forkRows(pg.path, pg.paceFork);
        if (check(`${tag} activity: the Trove's rows read`, fr.length > 0, `${fr.length}`))
          await checkPace(page, tag, pg, fr, width);
      }
      check(`${tag}: console clean`, errors.length === 0, errors.slice(0, 3).join(" | "));
      await ctx.close();
      continue;
    }
    const PRICE = PRICE_STRIP;
    check(`${tag}: the price chart's tab opens`, await onPrice(page));
    await page.locator(PRICE).scrollIntoViewIfNeeded();
    if (!body) {
      // The answer was read before the listener saw it: read it as the page does.
      const u = new URL(`${BASE}${pg.path}`);
      const q =
        pg.query ??
        (pg.answer === "/api/aave-v3/flows"
          ? `wallet=${u.pathname.split("/").pop()}&market=${u.searchParams.get("market")}`
          : `collateralType=${u.pathname.split("/")[4]}`);
      body = await hostFetch(`${BASE}${pg.answer}?${q}`).then((r) => r.json());
    }
    const series = answerSeries(pg.answer, body, pg.path.split("/")[4]);

    // The value line as drawn: the strip's paths, or the chart's hook.
    const valueLine = () =>
      page.evaluate(
        () =>
          document
            .querySelector(":is([data-flows-combined], [data-pane-slot=chart]) [data-flow-value-line]")
            ?.getAttribute("data-flow-value-line") ??
          [
            ...document.querySelectorAll(
              ':is([data-flows-combined], [data-pane-slot=chart]) [data-flow-strip-view="value"] svg path',
            ),
          ]
            .map((p) => p.getAttribute("d"))
            .join("|"),
      );
    const besidePane = await inPane(page);
    const rowsAt = await page.$$eval(`${FLOWS} [data-flow-pips]`, (rows) =>
      rows.map((r) => r.closest("[data-pane-slot]")?.getAttribute("data-pane-slot") ?? "panel"),
    );
    check(
      `${tag}: one events row${besidePane ? ", the scrubber's in the pane's Chart tab" : " under the charts"}`,
      rowsAt.join() === (besidePane ? "chart" : "panel"),
      rowsAt.join(),
    );

    // The picker: each held asset with a series.
    // The heading's list (several assets: open it to read its options) or
    // the asset's name (one).
    const picker = page.locator("button[data-price-picker]");
    // The tip's toggles, once the series the chart opens on has landed.
    // Only a page that draws a level has the toggle: the Aave family's
    // health view and the Troves; a SparkLend page with no debt has no
    // health view.
    // Asked for, askLevels has read it.
    if ((pg.health && !asks) || pg.trove) await checkLevelToggle(page, tag, pg);
    // Retired beside a pane: its strip has no date tip, the list beside it
    // being the day's events.
    if (!(await inPane(page))) await checkEventsToggle(page, tag);
    if ((await picker.count()) > 0) {
      await picker.click();
      await page.waitForSelector('[role="listbox"] [data-price-asset]', { timeout: 5000 }).catch(() => {});
    }
    const listedAll = await listedAssets(page);
    if ((await picker.count()) > 0) await page.keyboard.press("Escape");
    // The health view (Aave V3, ruling 7) is listed first; the assets follow.
    const listed = listedAll.filter((s) => s !== healthView(pg).label);
    if (pg.health && asked) {
      await checkHealth(page, tag, pg, listedAll);
      if (!pg.noLevel) await checkPickedLevel(page, tag, listedAll, pg);
      if (pg.v4Spoke) await checkV4Levels(page, tag, pg, listedAll);
    }
    const pick = async (sym) => {
      if ((await picker.count()) === 0) return;
      await picker.click();
      await page.locator(`[role="listbox"] [data-price-asset="${sym}"]`).click();
    };
    const want = [...series.keys()];
    check(
      `${tag}: the picker lists each held asset with a series`,
      want.length > 0 && want.every((s) => listed.includes(s)) && listed.every((s) => want.includes(s)),
      `listed ${listed.join(",")}; answer ${want.join(",")}`,
    );

    // Each listed asset: the drawn days against the answer, and the charts'
    // how-to-read naming the series.
    for (const sym of listed) {
      await pick(sym);
      await page.waitForTimeout(250);
      const drawn = await page.$eval("[data-price-line]", (g) => ({
        observed: (g.getAttribute("data-price-observed") ?? "").split(",").filter(Boolean).map(Number),
        carried: (g.getAttribute("data-price-carried") ?? "").split(",").filter(Boolean).map(Number),
      }));
      const obs = series.get(sym) ?? new Map();
      const days = [...obs.keys()];
      const lo = Math.min(...days);
      const hi = Math.max(...days);
      const inRange = (d) => pg.answer.endsWith("/flows") || (d >= lo && d <= hi);
      const extra = drawn.observed.filter((d) => inRange(d) && !obs.has(d));
      const wrong = drawn.carried.filter((d) => inRange(d) && obs.has(d));
      check(
        `${tag} ${sym}: every day drawn observed is in the answer, none drawn carried is`,
        drawn.observed.length > 0 && extra.length === 0 && wrong.length === 0,
        `${drawn.observed.length} observed, ${drawn.carried.length} carried; extra ${extra.slice(0, 3)}; carried but answered ${wrong.slice(0, 3)}`,
      );
      const help = await howToRead(page, "price");
      check(`${tag} ${sym}: the charts' how-to-read names the series`, help?.includes(`The ${sym} price`), help ?? "");
    }
    // Back to the first asset for the stops.
    await pick(listed[0]);
    const rows = pg.trove ? await troveRows(pg.path) : null;
    if (rows) await checkTroveMarks(page, tag, pg, rows);
    if (rows && pg.pace) await checkPace(page, tag, pg, rows, width);
    const obs0 = series.get(listed[0]) ?? new Map();

    // Three stops: the opening, the middle and the day before today; the
    // price strip focused, which shows its readout as the cursor's tip.
    // The value line as the stops find it: read here, after the asset picks
    // and the health view's late reads, so the check below is about the
    // stops alone (on 0xfb93 the line read at load is not the line the stops
    // find, 23 Oct 2026, so the load-time read tested the picks and the late
    // reads along with them).
    await onPrice(page);
    const lineBeforeStops = await valueLine();
    const sl = page.locator(PRICE).first();
    await sl.focus();
    const max = Number(await sl.getAttribute("aria-valuemax"));
    const targets = [0, Math.floor(max / 2), Math.max(0, max - 1)];
    for (const target of targets) {
      if (!(await inPane(page))) await page.keyboard.press("Home");
      if (await inPane(page)) {
        const on = await keysTo(page, sl, target);
        check(`${tag}: the keys take the cursor to stop ${target}`, on, `at ${await sl.getAttribute("aria-valuenow")}`);
      } else {
        for (let i = 0; i < Math.floor(target / 7); i++) await page.keyboard.press("PageUp");
        for (let i = 0; i < target % 7; i++) await page.keyboard.press("ArrowRight");
      }
      await page.waitForTimeout(150);
      // Beside a pane the price chart is out of sight while the day's events load.
      const there = await page
        .waitForSelector("[data-price-readout]", { state: "attached", timeout: 30_000 })
        .then(() => true)
        .catch(() => false);
      if (!check(`${tag}: stop ${target}, the chart reads a price or says there is none`, there)) continue;
      const r = await page.$eval("[data-price-readout]", (e) => ({
        day: e.getAttribute("data-price-day"),
        block: e.getAttribute("data-price-block"),
        prov: !!e.querySelector(".prov-locate-box, [data-prov-covered], [data-prov-inspect], [data-prov-pickable]"),
        text: e.textContent,
      }));
      const now = Number(await sl.getAttribute("aria-valuenow"));
      if (rows) await checkLevelReadout(page, tag, now, r, rows);
      if (r.day == null) {
        check(`${tag}: stop ${now} has a price`, false, r.text ?? "");
        continue;
      }
      const day = Number(r.day);
      const point = obs0.get(day);
      // Outside the Liquity answer's days the Trove's own rows price the line.
      if (
        !point &&
        !pg.answer.endsWith("/flows") &&
        (day < Math.min(...obs0.keys()) || day > Math.max(...obs0.keys()))
      ) {
        check(`${tag}: stop ${now} reads a row's price outside the answer's days`, true, r.text ?? "");
        continue;
      }
      // An open Trove's today is the live read, which has no block.
      if (pg.trove && day === Math.floor(Date.now() / 86_400_000) && r.block === "") {
        check(`${tag}: stop ${now}, today reads the live price`, true, r.text ?? "");
        continue;
      }
      check(
        `${tag}: stop ${now}, the readout's block is the answer's block on its day`,
        point != null && String(point[1] ?? "") === (r.block ?? ""),
        `day ${day}: readout ${r.block}, answer ${point ? point[1] : "none"}; ${r.text}`,
      );
      if (BASE.includes("localhost")) check(`${tag}: stop ${now}, the price is inside a <Prov>`, r.prov);
    }

    if (rows) await checkTroveEnd(page, tag, pg, rows, sl);
    if (lw) await ((await inPane(page)) ? checkPaneSteps : checkLwSteps)(page, tag, width < 640);
    if (lw) await checkLwClick(page, tag);
    if (lw && width >= 640) await checkLwWheel(page, tag);

    // The value line is the one it was: the stops moved the cursor only.
    await onPrice(page);
    await sl.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(300);
    check(
      `${tag}: the value line is unchanged by the stops`,
      (await valueLine()) === lineBeforeStops && lineBeforeStops.length > 0,
    );
    check(`${tag}: console clean`, errors.length === 0, errors.slice(0, 3).join(" | "));
    check(
      `${tag}: opening the page makes at most ${OPEN_API_MAX} /api calls`,
      apiCalls.open <= OPEN_API_MAX,
      `${apiCalls.open}`,
    );
    if (pressed.has(page))
      check(
        `${tag}: the liquidation button's press starts at most ${PRESS_API_MAX} more`,
        apiCalls.press <= PRESS_API_MAX,
        `${apiCalls.press}`,
      );
    if (pressed.has(page) && width < 640)
      check(
        `${tag}: the press is answered from the 1280 view's reads, none from the chain`,
        replay.missing.length === 0,
        `${replay.served} answered; no saved answer for ${replay.missing.slice(0, 6).join(", ") || "none"}`,
      );
    await Promise.allSettled(keeping);
    await ctx.close();
  }
}

await browser.close();
console.log(`\n${checked - failures}/${checked} checks pass`);
process.exit(failures === 0 && checked > 0 ? passExit(checked) : 1);
