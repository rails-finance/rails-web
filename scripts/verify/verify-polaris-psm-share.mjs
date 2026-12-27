// The Polaris PSM share: written on the sheet and in the explanation, waiting
// in the overview's tips.
// ---------------------------------------------------------------------------
// Polaris has no per-CDP redemption event: the PSM's mints and redemptions
// move every CDP's share pro rata, and the effect settles on the CDP's own
// next CDPUpdated as `_mintRedeemCollGain` / `_mintRedeemDebtGain`.
// The row head states no PSM figure (Miles, 18 Oct 2026: values live in T2
// and T3). On the page's saved samples (lib/polaris-samples.mjs) it proves:
//
//   1. Rows with a share, on both signs, on both markets: the head opens on the
//      holder's act ("Borrowed", "Added collateral") or on "Balances updated",
//      and carries no "PSM share" label, no net and neither leg; the sheet's
//      Collateral and Debt tabs carry a "PSM share" row each with its signed
//      leg; the explanation nets the legs at the price of the row's block,
//      with its side in words, or, on a row that only brought the balances up
//      to date, states the two legs. 1x proves the comparison rejects a figure
//      1% off. 1u stubs the page's timeline payload so one row arrives without
//      `priceAtBlock` and reads the two signed legs off the explanation.
//   2. A row with no share has no PSM row on its sheet.
//   3. No row head carries the label.
//   4. The Lifetime flows name the net shares "Net PSM shares" on both sides,
//      never "PSM redemptions".
//   5. The share not yet written stands in the Collateral and Debt headlines'
//      tips, each in its own unit, signed.
//
// Every expected figure comes from the sample's raw rows.
//
// Run:  BASE=http://localhost:3000 node scripts/verify/verify-polaris-psm-share.mjs

import { chromium } from "./lib/browser.mjs";
import { openFigureTab, openPaneTab, openStanding, paneBody, rowById, showSheetColumn } from "./lib/event-pane.mjs";
import {
  figuresOf,
  headline,
  openSample,
  polarisSample,
  readFigure,
  sampleContext,
  signedAmount,
  wad,
} from "./lib/polaris-samples.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

// The house formatNumber restated: at most `places` decimals, and an amount
// that would round to 0 reads to 3 significant digits.
function amountText(n, places = 3) {
  const a = Math.abs(n);
  const s = a.toLocaleString("en-US", { maximumFractionDigits: places });
  if (a === 0 || Number(s.replace(/,/g, "")) !== 0) return s;
  return a < 1e-6 ? "<0.000001" : a.toLocaleString("en-US", { maximumSignificantDigits: 3 });
}
/** The pETH leg reads to four decimals, the debt to three. */
const pethText = (n) => amountText(n, 4);
const minus = (n) => (n < 0 ? "−" : "");
const sign = (n) => (n < 0 ? "−" : "+");
const PSM_LABEL = "PSM share";

const legs = (row) => ({ coll: wad(row.mint_redeem_coll_gain), debt: wad(row.mint_redeem_debt_gain) });
const netOf = (row) => legs(row).coll * wad(row.price_at_block_raw) - legs(row).debt;
/** What the explanation states for one row. */
function wantedProse(row, stable, { priced = true } = {}) {
  const { coll, debt } = legs(row);
  const both = `${sign(coll)}${pethText(coll)} pETH and ${sign(debt)}${amountText(debt)} ${stable}`;
  // Operation 4 is the CDP brought up to date with no act of the holder's.
  if (Number(row.operation) === 4) return `market trades ${both}`;
  if (!priced) return `moved ${both} through this position since the previous event`;
  const net = netOf(row);
  return `netted ${amountText(net)} ${stable} ${net < 0 ? "against the holder" : "for the holder"} since the previous event at this block's price`;
}

const oneLine = (s) => (s ?? "").replace(/\s+/g, " ").trim();
const headsOf = (scope) => scope.locator('[data-anatomy~="T1"]').evaluateAll((els) => els.map((e) => e.textContent));

/** One event as the page tells it: its row's head, the PSM rows of its sheet's
 *  Collateral and Debt tabs, and its explanation. */
async function readEvent(page, id) {
  await rowById(page, id).waitFor({ state: "visible", timeout: 60_000 });
  const head = oneLine((await headsOf(rowById(page, id)))[0]);
  const sheet = {};
  await openPaneTab(page, "figures");
  for (const tab of ["collateral", "debt"]) {
    if (!(await openFigureTab(page, tab))) continue;
    // The pane's sheet draws one value column, amounts or dollars, by a switch.
    await showSheetColumn(page, "tokens");
    sheet[tab] = await paneBody(page, "figures", id)
      .locator('[data-sheet-row="psm"]')
      .evaluateAll((els) =>
        els
          .map((e) => ({ label: e.textContent.trim(), cell: e.querySelector('[data-sheet-col="phone"]') }))
          .filter((r) => r.cell?.checkVisibility())
          .map((r) => ({ label: r.label, amount: r.cell.innerText.trim() })),
      );
  }
  await openPaneTab(page, "explanation");
  const prose = oneLine(
    await paneBody(page, "explanation", id)
      .innerText({ timeout: 15_000 })
      .catch(() => ""),
  );
  return { head, sheet, prose };
}

console.log("Polaris: the PSM share, on the sheet, in the explanation and in the overview\n");
console.log(`BASE ${BASE}\n`);

const browser = await chromium.launch();
const ctx = await sampleContext(browser);

// ── 1. rows with a share ─────────────────────────────────────────────────────

check(
  "1x. the comparison rejects a net 1% off",
  amountText(37.979) !== amountText(37.979 * 1.01) && pethText(0.0587) !== pethText(0.0587 * 1.01),
);

const EVENTS = [
  { sample: "sample", row: 1, verb: "Balances updated" },
  { sample: "sample", row: 42, verb: "Balances updated" },
  { sample: "settled", row: 1, verb: "Balances updated" },
  { sample: "gold", row: 8, verb: "Added collateral" },
  { sample: "repaid", row: 1, verb: "Borrowed" },
  { sample: "repaid", row: 3, verb: "Withdrew collateral" },
];

for (const { sample, row: at, verb } of EVENTS) {
  const s = polarisSample(sample);
  const row = s.rows[at];
  const { coll, debt } = legs(row);
  const name = `${sample}, block ${Number(row.block_number).toLocaleString("en-US")}`;
  const page = await openSample(ctx, s, { at: row.event_key });
  const event = await readEvent(page, row.event_key);
  await page.close();
  const stated = [pethText(coll), amountText(debt), amountText(netOf(row))].filter((t) => event.head.includes(t));
  check(
    `1a. ${name}: the head opens on "${verb}" and states no PSM figure`,
    event.head.startsWith(verb) && !event.head.includes(PSM_LABEL) && stated.length === 0,
    `${event.head}${stated.length ? ` (states ${stated.join(", ")})` : ""}`,
  );
  const want = { collateral: `${minus(coll)}${pethText(coll)}`, debt: `${minus(debt)}${amountText(debt)}` };
  check(
    `1b. ${name}: the sheet carries a "${PSM_LABEL}" row under Collateral (${want.collateral}) and Debt (${want.debt})`,
    ["collateral", "debt"].every(
      (tab) =>
        event.sheet[tab]?.length === 1 &&
        event.sheet[tab][0].label.startsWith(PSM_LABEL) &&
        event.sheet[tab][0].amount === want[tab],
    ),
    JSON.stringify(event.sheet),
  );
  const prose = wantedProse(row, s.stable);
  check(`1c. ${name}: the explanation states "${prose}"`, event.prose.includes(prose), event.prose.slice(0, 400));
}

// ── 1u. a row with no price: the two signed legs ─────────────────────────────
{
  const s = polarisSample("repaid");
  const row = s.rows[1];
  const want = wantedProse(row, s.stable, { priced: false });
  // The server seeds the page's events, so the stub rewrites the document: the
  // event's object runs from its `id` to the next event's, and the price object
  // inside it is removed.
  let stubbed = 0;
  const page = await ctx.newPage();
  await page.route(
    (u) => u.pathname === `/sepolia/polaris/${s.market}/${s.id}`,
    async (route) => {
      const res = await route.fetch();
      let html = await res.text();
      const start = html.indexOf(`{\\"id\\":\\"${row.event_key}\\"`);
      if (start >= 0) {
        const next = html.indexOf('{\\"id\\":\\"', start + 10);
        const end = next < 0 ? html.length : next;
        const cut = html.slice(start, end).replace(/\\"priceAtBlock\\":\{[^{}]*\},?/g, () => {
          stubbed++;
          return "";
        });
        html = html.slice(0, start) + cut + html.slice(end);
      }
      await route.fulfill({ response: res, body: html });
    },
  );
  await page.goto(`${BASE}${s.path}&at=${encodeURIComponent(row.event_key)}`, {
    waitUntil: "domcontentloaded",
    timeout: 180_000,
  });
  if (check("1u. the page's embedded timeline was stubbed: the row has no price", stubbed > 0, `${stubbed} removed`)) {
    const event = await readEvent(page, row.event_key);
    check(
      `1u. the unpriced explanation states "${want}", and no net`,
      event.prose.includes(want) && !/netted/.test(event.prose),
      event.prose.slice(0, 400),
    );
    check(`1u. the unpriced head carries no "${PSM_LABEL}" label`, !event.head.includes(PSM_LABEL), event.head);
  }
  await page.close();
}

// ── 2. a row with no share ───────────────────────────────────────────────────
for (const sample of ["sample", "gold", "repaid", "liquidated"]) {
  const s = polarisSample(sample);
  const row = s.rows[0];
  const { coll, debt } = legs(row);
  const page = await openSample(ctx, s, { at: row.event_key });
  const event = await readEvent(page, row.event_key);
  check(
    `2. ${sample}: the opening wrote no share, and neither its head, its sheet nor its explanation states one`,
    coll === 0 &&
      debt === 0 &&
      event.head.startsWith("Opened position") &&
      event.sheet.collateral?.length === 0 &&
      event.sheet.debt?.length === 0 &&
      event.prose !== "" &&
      !/PSM|market trades/.test(event.prose),
    `${event.head} · ${JSON.stringify(event.sheet)}`,
  );
  await page.close();
}

// ── 3, 4, 5. the page round them ─────────────────────────────────────────────
for (const sample of ["sample", "gold", "settled"]) {
  const s = polarisSample(sample);
  const { chain, stable } = s;
  // Landing on an event draws a run's rows one by one, and the flows up to it.
  const at = s.rows[s.rows.length - 1].event_key;
  const page = await openSample(ctx, s, { at });
  await rowById(page, at).waitFor({ state: "visible", timeout: 60_000 });
  const heads = await headsOf(page.locator("[data-event-id]"));
  const labelled = heads.filter((t) => t.includes(PSM_LABEL));
  check(
    `3. ${sample}: no row head carries "${PSM_LABEL}"`,
    heads.length > 0 && labelled.length === 0,
    `${heads.length} heads, ${labelled.length} with it`,
  );

  await openStanding(page);
  await openPaneTab(page, "chart");
  const named = await page
    .locator('[aria-label*="Net PSM shares"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const life = figuresOf(s).life;
  const sides = [
    [life.collIn, "pETH"],
    [life.collOut, "pETH"],
    [life.debtIn, stable],
    [life.debtOut, stable],
  ].filter(([v]) => v > 0).length;
  const old = await page.evaluate(() =>
    [document.body.innerText, ...[...document.querySelectorAll("[aria-label]")].map((e) => e.ariaLabel)].some((t) =>
      /PSM redemptions/i.test(t),
    ),
  );
  check(
    `4. ${sample}: the flows name "Net PSM shares" on each of ${sides} sides, and "PSM redemptions" stands nowhere`,
    named.length >= sides && sides > 0 && !old,
    named.join(" | "),
  );

  const coll = await readFigure(page, headline("collateral"));
  const debt = await readFigure(page, headline("debt"));
  const label = "Share of the market's trades since";
  const want = [
    signedAmount(wad(chain.mintRedeemCollChangeRaw), "pETH"),
    signedAmount(wad(chain.mintRedeemDebtChangeRaw), stable),
  ];
  check(
    `5. ${sample}: the share not yet written stands in the headlines' tips (${want.join(", ")})`,
    coll?.tip[label] === want[0] && debt?.tip[label] === want[1],
    `${coll?.tip[label]} · ${debt?.tip[label]}`,
  );
  await page.close();
}

await ctx.close();
await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — the Polaris PSM share holds on the sheet, in the explanation and in the overview`,
);
process.exit(failures ? 1 : 0);
