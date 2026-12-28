// Polaris: the PSM's shares get a net-outcome bullet in the Lifetime flows,
// valued at the feed when each settled and at the latest block's.
// ---------------------------------------------------------------------------
// A PSM trade moves every CDP's collateral and debt pro rata, and the share is
// written at the CDP's next event. Its effect on equity is
// mintRedeemCollGain × price − mintRedeemDebtGain. This script sums it from the
// raw log rows of the page's saved samples (lib/polaris-samples.mjs) and
// proves:
//
//   1. The bullet stands on every sample and states the sum of each share at
//      the price of the block it settled in.
//   2. It states the summed legs at the latest block's price, and leaves that
//      clause out where the live read did not answer.
//   3. It carries no "profit", no "%" and no split into redemption and mint
//      shares.
//   4. Live: a Liquity V2 trove with a redemption keeps its own bullet
//      (liquityRedemptionOutcome; TROVE_B, a WETH trove).
//   5. The markdown export carries the outcome line with both figures.
//
// 1x proves the comparison rejects a figure 1% off.
//
// Run:  BASE=http://localhost:3000 node scripts/verify/verify-polaris-psm-outcome.mjs
//       PARTS=fixtures  the samples alone; PARTS=live  the live check alone

import { chromium } from "./lib/browser.mjs";
import { copyPositionMarkdown } from "./lib/copy-position.mjs";
import { openPaneTab, openStanding, paneSlot, STANDING } from "./lib/event-pane.mjs";
import { figuresOf, inPart, openSample, polarisSample, sampleContext, signedAmount } from "./lib/polaris-samples.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

/** The position today in full, under the overview, holds the flows' bullets. */
const standingOutcome = (page) => page.locator(`${STANDING} [data-flows-outcome]`).first();
const stripText = async (loc) => ((await loc.count()) > 0 ? (await loc.textContent()).replace(/\s+/g, " ") : "");

console.log("Polaris: the PSM shares' net outcome, valued at the feed\n");
console.log(`BASE ${BASE}\n`);

const browser = await chromium.launch();

if (inPart("fixtures")) {
  check("1x. the comparison rejects a figure 1% off", signedAmount(139.37 * 1.01) !== signedAmount(139.37));
  const ctx = await sampleContext(browser);
  for (const name of ["sample", "gold", "settled", "repaid", "liquidated", "below", "unread"]) {
    const s = polarisSample(name);
    const f = figuresOf(s);
    const page = await openSample(ctx, s);
    await openStanding(page);
    await standingOutcome(page)
      .waitFor({ state: "attached", timeout: 30_000 })
      .catch(() => {});
    const text = await stripText(standingOutcome(page));
    const settled = signedAmount(f.life.psmAtSettle, s.stable);
    check(
      `1. ${name}: the bullet states each share at the price it settled at (${f.life.psmAtSettle.toFixed(4)})`,
      text.includes(`Priced at each event, the market’s trades changed this position’s equity by ${settled}`),
      text || "no bullet",
    );
    const today = s.chain ? signedAmount(f.psmNow, s.stable) : null;
    check(
      today
        ? `2. ${name}: and the summed legs at the latest block's price (${f.psmNow.toFixed(4)})`
        : `2. ${name}: with no live read it states no figure at the latest block's price`,
      today ? text.includes(`, and at the price now by ${today}`) : text !== "" && !/price now/.test(text),
      text || "no bullet",
    );
    check(
      `3. ${name}: it says no "profit", no "%" and no redemption or mint split`,
      text !== "" && !/profit|%|redemption shares|mint shares/i.test(text),
    );
    const line = /- \*\*PSM outcome at the feed:\*\*[^\n]*/.exec(await copyPositionMarkdown(page))?.[0] ?? "";
    check(
      `5. ${name}: the export's outcome line carries the same figure${today ? "s" : ""}`,
      line.includes(settled) && (today ? line.includes(today) : !/latest block/.test(line)),
      line || "line absent",
    );
    await page.close();
  }
  await ctx.close();
}

if (inPart("live")) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1600 } });
  // ── 4. a Liquity V2 trove with a redemption ──────────────────────────────────
  // TROVE_B, a WETH trove that has been redeemed.
  const TROVE_B = "29779854367542649123526514384205099621162281315544372345570836626121545773770";
  const troveUrl = `${BASE}/ethereum/liquity-v2/trove/WETH/${TROVE_B}`;
  const pageTrove = await context.newPage();
  await pageTrove.goto(troveUrl, { waitUntil: "domcontentloaded", timeout: 180_000 });
  const troveFlows = await openPaneTab(pageTrove, "chart", { timeout: 120_000 });
  const troveHeadline = paneSlot(pageTrove, "chart").locator('[data-flow-headline-row="collateral"]').first();
  await troveHeadline.waitFor({ timeout: 60_000 }).catch(() => {});
  check(
    "4a. live: TROVE_B's Lifetime flows render in the pane's Chart tab",
    troveFlows && (await troveHeadline.count()) > 0,
  );
  await openStanding(pageTrove);
  await standingOutcome(pageTrove)
    .waitFor({ state: "attached", timeout: 30_000 })
    .catch(() => {});
  const troveStripText = await stripText(standingOutcome(pageTrove));
  check(
    "4c. live: liquityRedemptionOutcome's bullet renders (\"… at the time, … at the latest block's price\")",
    /at the time, [+−]\$[\d,.]+ at the latest block.s price/i.test(troveStripText),
    troveStripText,
  );
  await pageTrove.close();
  await context.close();
}

await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — the Polaris PSM net outcome holds`,
);
process.exit(failures ? 1 : 0);
