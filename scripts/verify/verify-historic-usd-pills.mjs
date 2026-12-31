// Live in-browser verification of the historic USD pills (Aave V3 + Spark) —
// the mig-092 per-event oracle-at-block prices already shipped to the event
// timelines on 2026-07-16 (8d36ad5/c8b26c4/354ce38). This script does not
// build anything new; it re-derives the expected numbers from the SAME
// wallet's timeline API payload and checks the rendered DOM agrees, on both
// protocols: the event sheet's Collateral total, the price row's chip,
// liquidation forensics (both legs + premium), and the total's receipt
// formula, read in the pane beside the timeline (no "Untraced input" caution anywhere on
// the card).
//
// NO ROW NUMBER IS PINNED HERE. Event numbers renumber whenever a backfill
// inserts past rows, so each case names the immutable coordinate (the block,
// plus the type and symbol that pick one row out of it) and the number is
// counted off the API.
//
// AN OLDER ROW IS READ IN FIRST (lib/reach-row.mjs): up to 12 more page reads
// an event, so up to 48 for two events on each of the two protocols.
//
// claude-in-chrome cannot reach localhost — this script is the check.
// Run against a dev server:  BASE=http://localhost:3021 node scripts/verify/verify-historic-usd-pills.mjs

import { chromium } from "./lib/browser.mjs";
import { receiptIn } from "./lib/prov-inspector.mjs";
import { openFigureTab, openPaneTab, paneBody, selectRow, ungroupBesidePane } from "./lib/event-pane.mjs";

import { reachRow } from "./lib/reach-row.mjs";

import { BASE, hostFetch } from "./lib/host.mjs";

let failures = 0;
const check = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
};

// ── Test wallets (located by curling the timeline proxy routes against the
// dev server's live data from the onboarding box) ──────────────────────────────
//
// ⚠️ Event numbers are 1-based CHRONOLOGICAL over the wallet's whole
// timeline (useTimelineEvents), so a backfill that inserts PAST rows
// renumbers everything after the insertion point. Migs 159/160 (2026-08-13)
// did exactly that — BalanceTransfer rows joined both timelines, and the
// receive_a_token seizure's paired transfer_out lands directly BEFORE its
// liquidation row — which moved the pins by +9 and +1.
//
// SO NO EVENT NUMBER IS PINNED HERE ANY MORE. Each case names the immutable
// coordinate — the BLOCK, plus the event type and reserve symbol that pick one
// row out of that block — and `resolveEventNumber` counts the number off the
// timeline API at run time. The next backfill renumbers the DOM and the API
// together, so it moves this file's pins with it instead of reddening it.
const AAVE_V3_WALLET = "0xc593352eefa7c45863525a3194870929fd6f5948";
const SPARK_WALLET = "0xf2b07a31316ee4eca5c14c5f237a9903b4806236";

// THE TOKEN-ONLY ARM IS GONE (2026-09-25, rails-ops TO-DO-ui-jobs §50). It
// drove one claim — an event carrying no oracle-at-block price renders no
// AtBlockPriceFootnote pill — against a specimen swept out of the positions
// listing at run time, and it had started answering NO EVIDENCE because the
// sweep found nothing to drive. The sweep was not looking in the wrong place:
// there is nothing left to find. What was searched on rails.finance that day,
// counting only ORDINARY rows (a liquidation carries `collateralPrice` and
// `debtPrice` and never a `price`, so every one of them reads as unpriced and
// the sweep always excluded them):
//
//   aave-v3 core      172 wallets / ~6,000 events, twelve offsets spread over
//                     the whole 249,560-row listing        → 0 unpriced
//   aave-v3 prime      94 wallets / 32,923 events          → 0 unpriced
//   aave-v3 etherfi    97 wallets /    418 events          → 0 unpriced
//   spark              92 wallets / 44,524 events          → 0 unpriced
//
// The oracle-price filler has caught up with the whole history: mig 092's
// floor is behind it and no listed reserve is missing from its roster. The one
// place an unpriced row still appears is the last few minutes of CHAIN HEAD,
// where the filler trails the indexer — three such rows were read at 26,054,696
// –26,054,700 and all three were priced again twenty minutes later. A check
// resting on that is red whenever the filler is level, which is most of the
// time, so it is not a repoint; it is the same bet against the data improving
// that the pinned absence before it was.
//
// To bring the claim back, give it a specimen that cannot be filled in — a
// fixture the price lane is defined not to cover — rather than an absence
// discovered in live data.

// ── The API side: where every event number comes from ───────────────────

/** GET one of the dev server's proxy routes. The backend rate-limits, and a 429
 *  in the middle of a sweep is not a finding about the pills — back off and
 *  retry rather than letting it read as a missing specimen. */
async function api(path, tries = 5) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    const res = await hostFetch(`${BASE}${path}`).catch((e) => {
      last = e;
      return null;
    });
    if (res?.ok) return res.json();
    if (res) last = new Error(`${res.status} ${path}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw last ?? new Error(`failed ${path}`);
}

/** The event at `block` of type `eventType` (on `symbol` where given) — the
 *  selection resolveEventNumber makes, without its count. */
const findEvent = (events, { block, eventType, symbol }) =>
  events.find((e) => {
    const d = e.context?.data ?? {};
    return (
      e.blockNumber === block &&
      d.eventType === eventType &&
      (!symbol || d.reserveSymbol === symbol || d.collateralSymbol === symbol)
    );
  });

/** The figure an Aave-family card's Collateral cell closes on: the side's total
 *  after the transaction, Σ exact balance × price ÷ 10^decimals over the
 *  reserves whose collateral switch is on, restated from the position-state
 *  answer the card reads, in whole dollars (the cell rounds the same sum, and
 *  an asset's own dollars are apportioned to it, so a caller compares within
 *  a dollar). A served event carries its tx hash as the third `:` segment of
 *  its id. Null when there is no answer, or a reserve is unpriced. With it,
 *  `price`: the oracle's price of the event's token from the same answer. */
async function collateralAfter(wallet, market, event, path) {
  const none = { usd: null, price: null };
  if (!event) return none;
  const tx = event.txHash ?? String(event.id).match(/0x[0-9a-f]{64}/i)?.[0];
  const qs = new URLSearchParams({ wallet, market, block: String(event.blockNumber), tx });
  const state = await api(`${path}?${qs}`, 2).catch(() => null);
  if (!state?.reserves) return none;
  const base = state.reserves.find((r) => r.symbol === event.context?.data?.reserveSymbol)?.priceBase;
  const price = base ? Number(base) / 1e8 : null;
  let sum = 0n;
  for (const r of state.reserves) {
    if (!r.collateral?.after || BigInt(r.supply.after) === 0n) continue;
    if (!r.priceBase || r.decimals == null) return { usd: null, price };
    sum += (BigInt(r.supply.after) * BigInt(r.priceBase)) / 10n ** BigInt(r.decimals + 4);
  }
  return { usd: Number(sum) / 1e4, price };
}

const usdText = (n) => "$" + Math.round(n).toLocaleString("en-US");
/** "$14,395" -> 14395; NaN where the text is no dollar figure. */
const usdOf = (text) => Number(text.replace(/[^0-9.]/g, ""));

const timelinePath = (proto, wallet) =>
  proto === "aave-v3"
    ? `/api/aave-v3/timeline?wallet=${wallet}&market=core`
    : `/api/${proto}/timeline?wallet=${wallet}`;

/** The 1-based chronological number the timeline will render for the event at
 *  `block` of type `eventType` (and, where a block holds more than one, the one
 *  on `symbol`). The API returns the wallet's whole history in block order, so
 *  the number is that row's position — the same count `useTimelineEvents` does.
 *
 *  It insists on EXACTLY ONE match. A pin that no longer selects a row, or that
 *  has become ambiguous, is reported here rather than downstream as an empty
 *  card locator, which is the shape that reads as "nothing violated the rule". */
function resolveEventNumber(events, { block, eventType, symbol }, label) {
  const hits = events
    .map((e, i) => ({ n: i + 1, e }))
    .filter(({ e }) => {
      const d = e.context?.data ?? {};
      if (e.blockNumber !== block || d.eventType !== eventType) return false;
      if (!symbol) return true;
      return d.reserveSymbol === symbol || d.collateralSymbol === symbol;
    });
  check(
    `${label}: exactly one ${eventType} at block ${block}${symbol ? ` on ${symbol}` : ""}`,
    hits.length === 1,
    `${hits.length} matched`,
  );
  return hits.length === 1 ? hits[0].n : null;
}

// ── Helpers ─────────────────────────────────────────────────────────────

/** Grow the render window until every event is painted. The cap counts PRESSES,
 *  and one press paints `TIMELINE_PAGE_ROWS` (lib/shared/timeline-opening-balance.ts)
 *  — halve that constant and a fixed cap reaches half as far, so the cap is set
 *  well above what any fixture here needs and the loop leaves as soon as the
 *  control is gone. */
async function showAll(page) {
  for (let i = 0; i < 25; i++) {
    const btn = page.getByRole("button", { name: /^Show \d+ more$/ });
    if ((await btn.count()) === 0) break;
    await btn.click();
    await page.waitForTimeout(150);
  }
}

/** The event's figures: its body in the pane's Figures tab once its row is
 *  brought into the list (its group and the older rows read) and selected, the pane stating its number. Null
 *  where the pane never drew it. */
async function openEvent(proto, page, { num, id }) {
  const drawn =
    !!id && (await reachRow(page, id, num)) && (await selectRow(page, id)) && (await openPaneTab(page, "figures"));
  const body = drawn ? paneBody(page, "figures", id) : null;
  const there =
    body != null &&
    (await body.waitFor({ state: "visible", timeout: 20000 }).then(
      () => true,
      () => false,
    ));
  check(`${proto}: the pane draws the figures of event #${num}`, there, id ?? "no such event in the answer");
  if (!there) return null;
  const said =
    (await page
      .locator("[data-pane-foot]")
      .first()
      .getAttribute("data-event-count", { timeout: 5000 })
      .catch(() => null)) ?? "";
  check(
    `${proto}: the pane numbers it #${num}`,
    said.replace(/,/g, "").startsWith(`${num} of `),
    said || "no number stated",
  );
  return body;
}

/** The side's dollars after the transaction: the event sheet's total for
 *  that side (decision 0042, `data-sheet-side` / `data-sheet-row="total"`), on
 *  the side's tab under Figures, which is left open. */
async function sideUsdText(card, side) {
  await openFigureTab(card.page(), side);
  const total = card.locator(`[data-sheet-side="${side}"] [data-sheet-row="total"] [role="group"]`).first();
  if (!(await total.count())) return "";
  const text = (await total.innerText()).trim();
  return /\$/.test(text) ? text : "";
}

/** The dollars of the event's rows on a side: the sheet's rows outside its
 *  layers, less the total and Before (the event's rows, whatever key the
 *  builder gave them), on the side's tab. Where the side holds several assets
 *  the event's row stands under its asset in the list of them, keyed "event-". */
async function eventRowUsd(card, side) {
  await openFigureTab(card.page(), side);
  return card.locator(`[data-sheet-side="${side}"] [data-sheet-row]`).evaluateAll((rows) =>
    rows
      .filter((r) =>
        r.closest('[data-sheet-layer="assets"]')
          ? r.getAttribute("data-sheet-row").startsWith("event-")
          : !r.closest("[data-sheet-layer]") && !["total", "before"].includes(r.getAttribute("data-sheet-row")),
      )
      .map((r) => r.querySelector('[data-sheet-col="usd"]')?.textContent?.trim() ?? "")
      .filter((t) => t.includes("$")),
  );
}

/** The event's words under every tab of Figures, left on Overview, where the
 *  price row and the liquidation's legs stand. */
async function wordsUnderTabs(card) {
  const said = [];
  for (const tab of ["collateral", "debt", "risk", "overview"]) {
    await openFigureTab(card.page(), tab);
    said.push(await card.innerText());
  }
  return said.join("\n");
}

/** An Aave V3 Ethereum event reads its balances when its figures are drawn
 *  (rails-ops TO-DO-ui-jobs §19), and its USD chips arrive with that answer:
 *  wait for it before reading them. */
async function positionStateSettled(proto, card) {
  if (proto === "spark") {
    // Spark reads the account when the event is selected; its sheet stands as
    // a skeleton until the read lands. The total is on the side's tab.
    await openFigureTab(card.page(), "collateral");
    await card
      .locator('[data-sheet] [data-sheet-row="total"]', { hasText: "$" })
      .first()
      .waitFor({ timeout: 90000 })
      .catch(() => {});
    return;
  }
  await card
    .locator('[data-position-state="ready"], [data-position-state="unavailable"]')
    .first()
    .waitFor({ timeout: 90000 })
    .catch(() => {});
  check(
    `${proto}: the open card's position state is ready`,
    (await card.locator('[data-position-state="ready"]').count()) > 0,
  );
}

/** Read the receipt behind a card value matching `valueText`, on the timeline
 *  where the card stands open: the inspector is armed from the profile menu's
 *  switch (ui-jobs 625), which does not arm event pages. Returns null if no
 *  pickable value matched. */
async function openReceiptFor(proto, wallet, card, valueText) {
  return receiptIn(card, valueText);
}

// ── Runner ──────────────────────────────────────────────────────────────

const browser = await chromium.launch();
const pageErrors = [];

/** Open a wallet's position page with both USD switches on, every
 *  event painted. */
async function openTimeline(proto, wallet) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${proto}/${wallet}: ${e}`));
  // An event in a group has a row to select only with grouping off.
  await ungroupBesidePane(page);
  await page.goto(`${BASE}/ethereum/${proto}/${wallet}`, { waitUntil: "domcontentloaded", timeout: 240000 });
  await page
    .getByText(/^[\d,]+ events?$/)
    .first()
    .waitFor({ state: "visible", timeout: 60000 });

  await showAll(page);
  return page;
}

async function runProtocol(proto, wallet, cases) {
  const page = await openTimeline(proto, wallet);

  // ── Priced ordinary event ──────────────────────────────────────────
  // A case whose number did not resolve has already been reported by
  // `resolveEventNumber`; driving the DOM with a null would only add a
  // locator timeout on top of the finding.
  if (cases.pricedOrdinary?.num != null) {
    const { num, symbol, priceText, price, expectedUsd, block } = cases.pricedOrdinary;
    const card = await openEvent(proto, page, cases.pricedOrdinary);
    if (card) {
      await positionStateSettled(proto, card);

      const text = await sideUsdText(card, "collateral");
      check(`${proto}: priced ordinary (#${num}, block ${block}) USD figure renders`, text !== "");
      if (text) {
        check(
          `${proto}: priced ordinary chip amount ≈ expected`,
          expectedUsd != null && Math.abs(usdOf(text) - expectedUsd) <= 1,
          `${text} against ${expectedUsd == null ? "(no position state)" : usdText(expectedUsd)}`,
        );
      }

      // Receipt: formula + valued operands, no "Untraced input" anywhere.
      const total = card.locator('[data-sheet-side="collateral"] [data-sheet-row="total"]').first();
      const panelText = text ? await openReceiptFor(proto, wallet, total, text) : null;
      check(
        `${proto}: USD chip receipt states the collateral's total after the transaction, at the price at this block`,
        !!panelText &&
          panelText.includes("Total collateral after this transaction") &&
          panelText.includes("price at this block"),
        panelText?.replace(/\s+/g, " ").slice(0, 200) ?? "no receipt",
      );
      const words = await wordsUnderTabs(card);
      check(`${proto}: card has no "Untraced input" caution`, words !== "" && !words.includes("Untraced input"));

      // Since ui-jobs 309 step 6 the price at the block stands in the card's
      // price row as a then/today chip, its source ("oracle at block") in the
      // chip's tip.
      const footnote = card.locator(`[data-price-row] [title*="oracle at block"][title^="${symbol} "]`).first();
      check(`${proto}: priced ordinary price-row chip renders`, (await footnote.count()) > 0);
      if ((await footnote.count()) > 0) {
        const text = await footnote.innerText();
        // A dollar price prints as the receipts show it (`priceText`,
        // lib/shared/shown-usd.ts): from $1 up, to six decimals with trailing
        // zeros trimmed, at least the cents.
        const printed = /\$([\d,]+\.\d+)/.exec(text)?.[1];
        const to = (n, max) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: max });
        check(
          `${proto}: the chip reads the oracle's price to six decimals, ${priceText} to the cent, its tip "${symbol} … oracle at block"`,
          printed != null && price != null && printed === to(price, 6) && to(price, 2) === priceText,
          `${text.replace(/\s+/g, " ").trim()} against ${price == null ? "(no position state)" : to(price, 6)} · tip "${await footnote.getAttribute("title")}"`,
        );
      }
    }
  }

  // ── Priced liquidation: both legs + forensics ───────────────────────
  if (cases.liquidation?.num != null) {
    const { num, block, premiumPct, seizedUsd, clearedUsd, collSymbol, collPrice, debtSymbol, debtPrice, captions } =
      cases.liquidation;
    const card = await openEvent(proto, page, cases.liquidation);
    if (card) {
      await positionStateSettled(proto, card);

      const legs = [];
      for (const side of ["collateral", "debt"]) if ((await eventRowUsd(card, side)).length > 0) legs.push(side);
      check(
        `${proto}: liquidation (#${num}, block ${block}) has dollars on BOTH sides' event rows`,
        legs.length === 2,
        `${legs.join(" + ") || "none"}`,
      );
      const words = await wordsUnderTabs(card);

      // LiquidationForensics draws the three captions its adapter passes
      // (`captions` below), not the shared defaults "Seized, at liquidation" /
      // "Cleared, at liquidation" / "Realized premium".
      check(
        `${proto}: LiquidationForensics seized-leg caption ${captions.seized} renders`,
        (await card.getByText(captions.seized).count()) > 0,
      );
      check(
        `${proto}: LiquidationForensics cleared-leg caption ${captions.cleared} renders`,
        (await card.getByText(captions.cleared).count()) > 0,
      );
      check(
        `${proto}: LiquidationForensics premium caption ${captions.premium} renders`,
        (await card.getByText(captions.premium).count()) > 0,
      );

      const bodyText = await card.innerText();
      check(`${proto}: seized-leg value ≈ ${seizedUsd}`, bodyText.includes(seizedUsd));
      check(`${proto}: cleared-leg value ≈ ${clearedUsd}`, bodyText.includes(clearedUsd));
      check(
        `${proto}: realized premium ${premiumPct} (near the market's liquidation bonus)`,
        bodyText.includes(premiumPct),
        bodyText.match(/[+−-]\d+\.\d{2}%/)?.[0] ?? "no percent found",
      );
      const priceRow = (await card.locator("[data-price-row]").allInnerTexts()).join(" ");
      check(
        `${proto}: the price row prices both legs (${collSymbol} ${collPrice}, ${debtSymbol} ${debtPrice})`,
        priceRow.includes(collPrice) && priceRow.includes(debtPrice),
        priceRow.replace(/\s+/g, " ").trim().slice(0, 160),
      );

      const panelText = await openReceiptFor(proto, wallet, card, seizedUsd);
      check(`${proto}: liquidation card has no "Untraced input" caution`, !words.includes("Untraced input"));
      check(
        `${proto}: liquidation receipts include amount × price at block`,
        !!panelText && panelText.includes("amount × price at block"),
      );
    }
  }

  await page.close();
}

// Numbers are counted off the API, never pinned. Fetching the two fixtures'
// timelines up front also proves the routes answer at all before the browser
// arm reads their DOM.
const aaveEvents = (await api(timelinePath("aave-v3", AAVE_V3_WALLET))).events ?? [];
const sparkEvents = (await api(timelinePath("spark", SPARK_WALLET))).events ?? [];
check(`aave-v3: fixture timeline is non-empty`, aaveEvents.length > 0, `${aaveEvents.length} events`);
check(`spark: fixture timeline is non-empty`, sparkEvents.length > 0, `${sparkEvents.length} events`);

// The Collateral cell closes on the side's total after the transaction, the
// EXACT balances × the oracle prices read at the block (rails-ops
// TO-DO-ui-jobs §19). The figure is re-derived at run time from the
// position-state answer for that event, the answer the card itself reads, and
// not pinned.
const AAVE_SUPPLY = { block: 24655255, eventType: "supply", symbol: "AAVE" };
const AAVE_LIQUIDATION = { block: 21919039, eventType: "liquidation" };
const SPARK_SUPPLY = { block: 21319438, eventType: "supply", symbol: "WETH" };
const SPARK_LIQUIDATION = { block: 21615423, eventType: "liquidation" };
const aaveAfter = await collateralAfter(
  AAVE_V3_WALLET,
  "core",
  findEvent(aaveEvents, AAVE_SUPPLY),
  "/api/aave-v3/position-state",
);
check(`aave-v3: the position state prices the collateral at block ${AAVE_SUPPLY.block}`, aaveAfter.usd != null);
const sparkAfter = await collateralAfter(
  SPARK_WALLET,
  "spark",
  findEvent(sparkEvents, SPARK_SUPPLY),
  "/api/chain/spark/position-state",
);
check(`spark: the position state prices the collateral at block ${SPARK_SUPPLY.block}`, sparkAfter.usd != null);

console.log(`\n=== Aave V3 — ${AAVE_V3_WALLET} ===`);
await runProtocol("aave-v3", AAVE_V3_WALLET, {
  pricedOrdinary: {
    num: resolveEventNumber(aaveEvents, AAVE_SUPPLY, "aave-v3"),
    id: findEvent(aaveEvents, AAVE_SUPPLY)?.id,
    block: AAVE_SUPPLY.block,
    symbol: "AAVE",
    priceText: "110.01",
    expectedUsd: aaveAfter.usd,
    price: aaveAfter.price,
  },
  liquidation: {
    num: resolveEventNumber(aaveEvents, AAVE_LIQUIDATION, "aave-v3"),
    id: findEvent(aaveEvents, AAVE_LIQUIDATION)?.id,
    block: 21919039,
    premiumPct: "6.75%",
    seizedUsd: "$4,130.27",
    clearedUsd: "$3,869.10",
    collSymbol: "AAVE",
    collPrice: "211.80",
    debtSymbol: "GHO",
    debtPrice: "1.00",
    // aave-v3-ct-event-detail.tsx: "Collateral to the liquidator" when the
    // block took a protocol fee, "Collateral seized" otherwise (web 9ac0b06).
    captions: {
      seized: /^Collateral (seized|to the liquidator)$/,
      cleared: "Debt cleared",
      premium: "Liquidator's premium",
    },
  },
});

console.log(`\n=== Spark — ${SPARK_WALLET} ===`);
await runProtocol("spark", SPARK_WALLET, {
  pricedOrdinary: {
    num: resolveEventNumber(sparkEvents, SPARK_SUPPLY, "spark"),
    id: findEvent(sparkEvents, SPARK_SUPPLY)?.id,
    block: SPARK_SUPPLY.block,
    symbol: "WETH",
    priceText: "3,651.25",
    expectedUsd: sparkAfter.usd,
    price: sparkAfter.price,
  },
  liquidation: {
    num: resolveEventNumber(sparkEvents, SPARK_LIQUIDATION, "spark"),
    id: findEvent(sparkEvents, SPARK_LIQUIDATION)?.id,
    block: SPARK_LIQUIDATION.block,
    premiumPct: "6.30%",
    seizedUsd: "$3,767.35",
    clearedUsd: "$3,544.07",
    collSymbol: "wstETH",
    collPrice: "3,653.19",
    debtSymbol: "USDC",
    debtPrice: "1.00",
    // spark-event-detail.tsx (web dc72536).
    captions: {
      seized: "Seized, to the liquidator",
      cleared: "Debt repaid by the liquidator",
      premium: "Liquidator's premium over the debt",
    },
  },
});

check("zero pageerrors across both protocol pages", pageErrors.length === 0, pageErrors.join(" | "));

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS GREEN" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures ? 1 : 0);
