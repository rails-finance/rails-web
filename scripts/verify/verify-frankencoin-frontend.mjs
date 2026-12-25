// Live frontend verification for the Frankencoin explorer.
// Run: node scripts/verify/verify-frankencoin-frontend.mjs [port]
//
// SECTION 1 — the chain lane, against a REAL open V2 position:
//   A. the overview renders collateral / debt / liq. price / headroom /
//      expiry / challenges in NATIVE units (values cross-checked against the
//      overlay API), and the Chart tab carries both sides in theirs;
//   B. the ANTI-DOLLAR check — no "$" appears anywhere in the page's visible
//      text (Frankencoin is oracle-free; nothing here may be priced in USD);
//   C. the risk grammar renders WITHOUT a health factor.
//
// SECTION 2 — the API-backed surfaces, against the LIVE index:
//   D. the listing renders real rows (native units, no dollars) and the
//      status / hub filters drive the backend;
//   E. the detail page of the known 5-slice V1 challenge position renders its
//      outcome, the challenge line in the note and the control that narrows
//      the timeline to the challenges, whose rows name the hub's number and
//      who paid what (the wire spells hub_version "V1": the casing
//      regression), the "Owner set at creation" initialization row, the
//      Auction Settlement reclassification, and the closed record's peaks;
//   F. the denied + forced-sale position renders its denied outcome, the sale
//      after it and the Forced Sale rows.
//
// SECTION 3 — the system view (/ethereum/frankencoin/system):
//   G. the balance sheet renders from the chain (supply / equity / reserve /
//      FPS price / Leadrate), the book renders from the index, and the page
//      stays dollar-free with no invented collateral total.
//
// WHAT ROTTED — a route, a vocabulary, and one figure that simply moved:
//
//   • THE ROUTE. Every explorer is chain-scoped now (rails-ops decision 0016),
//     so `/frankencoin/…` is a 308 to `/ethereum/frankencoin/…` and a cold
//     `networkidle` navigation across that hop times out. Following the fix
//     already made in `verify-feedback-frontend` (`e10fd6e4`): the pins move to
//     the live routes, and every navigation asserts the path the BROWSER landed
//     on is the expected one, so the next route move is a loud red here rather
//     than a silent redirect.
//
//   • THE VOCABULARY. `5f9b4e1e` gave the roster one card vocabulary:
//     "Minted" became "Debt", the closed record's "Highest recorded mint"
//     became "Highest recorded debt", and a denied position became a terminal
//     one with an outcome rather than a DENIED lifecycle pill. Three checks
//     were asserting copy the roster had deliberately retired.
//
//   • THE FIGURE. The owner-declared liquidation price on the open V2 subject
//     is 50,000 ZCHF/cbBTC at head, not the 41,000 pinned in July — an owner
//     may adjust it, so it was never a constant. Section 1's figures are now
//     derived FORWARD from the chain overlay this section already fetches:
//     read the chain value, format it by the house compact rule the card draws
//     through (restated below), and require that exact string on the page. The
//     overlay is also the section's positive control — it must return a live,
//     non-stale, non-zero position before any render assertion is believed.

import { writeFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import {
  openPaneTab,
  openStanding,
  OVERVIEW_ONLY,
  PANE,
  figuresText,
  selectRow,
  ungroupBesidePane,
} from "./lib/event-pane.mjs";
import { openPositionCards } from "./lib/position-card.mjs";
import { hostFetch } from "./lib/host.mjs";
import { drawWholeList, restoreNearRows } from "../lib/timeline-draw.mjs";
import { formatCompact as compact, formatDate } from "./lib/house-format.mjs";

const PORT = process.argv[2] ?? "3457";
// A real open V2 position: 150 cbBTC (8 decimals), several million ZCHF minted.
// The FIGURES are not pinned — the owner can adjust the declared price and can
// mint or repay — so they are read off the chain overlay at run time and the
// card is asserted against those. Only the position's SHAPE is pinned: open,
// V2, cbBTC collateral, ZCHF debt.
const POSITION = "0xDc189AC81BEC4db551A0478334691D71109d9382";
// The known 5-slice auction: V1, WETH, challenge #8 (plus a 3-slice averted
// challenge #0) — closed at head since Apr 2025, peak collateral 2 WETH, never
// minted. Closed at head is why these figures may still be pinned: a finished
// record's peaks are history and cannot move under the check.
const FIVE_SLICE = "0xa73ea04fef834e41a044f0bdddd959a9ff8fc639";
// Denied (vetoed) V2 position later cleared by forced sale — also terminal.
const DENIED_FORCED = "0xa99160993de03273750d3e253f75fe75f6084aaf";

const base = process.env.BASE ?? `http://localhost:${PORT}`;
const EXPLORER = "/ethereum/frankencoin";

const browser = await chromium.launch();
// The Vercel bypass header goes only to this project's hosts (lib/host.mjs),
// so a run against dev.rails.finance gets past its login and a local server
// sees no change.
const page = await browser.newPage();
// Runs beside a pane are one row; every event is a row here.
await ungroupBesidePane(page);

// How long a page may take to draw the chain overlay and the flows panel
// before the read is called early and the run says so.
const READY_MS = 45_000;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

const DATE_RX = /\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/;

/** Navigate, assert the browser LANDED on the route we meant, and return the
 *  page text. Two claims, not one: the text is read off whatever path the
 *  browser reached (redirects included), and that path is separately required
 *  to be the expected one — so a route that moves is named here instead of
 *  being followed silently into a check that then fails for the wrong reason. */
async function textOf(path, waitFor, { expectPath = path.split("?")[0], ready } = {}) {
  // A position page keeps a read open (the head, the prices chip), so the
  // page is read on `load`, a bounded wait for quiet, then `waitFor`.
  await page.goto(base + path, { waitUntil: "load", timeout: 180000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  const landed = new URL(page.url()).pathname;
  check(`route: ${path} is served at ${expectPath}`, landed === expectPath, `landed on ${landed}`);
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 30000 }).catch(() => {});
  // A listing's card draws closed; its lines are in the opened layer.
  await openPositionCards(page);
  // A page whose checks read late-drawing parts waits on their signals here.
  if (ready) await ready();
  const text = await page.evaluate(() => document.body.innerText);
  // TEXT_DIR=<dir> keeps each page's text, to read a failed check against.
  if (process.env.TEXT_DIR)
    writeFileSync(`${process.env.TEXT_DIR}/${path.replace(/[^a-z0-9]+/gi, "_").slice(0, 80)}.txt`, text);
  return text;
}

/** A figure of the overview by its label: its value's text, "" where the
 *  overview states none. */
const figure = (label) =>
  page
    .$eval(`[data-first-view-figure="${label}"]${OVERVIEW_ONLY} > :last-child`, (el) => (el.textContent ?? "").trim())
    .catch(() => "");
/** A headline of the overview by its hook. */
const headline = (hook) =>
  page
    .$eval(`[data-first-view-headline="${hook}"]${OVERVIEW_ONLY}`, (el) => (el.textContent ?? "").trim())
    .catch(() => "");
/** The outcome of an ended position, "" on one still open. */
const outcome = () => page.$eval("[data-first-view-outcome]", (el) => (el.textContent ?? "").trim()).catch(() => "");
/** The overview's note, by its lines' ids. */
const noteLines = () =>
  page.$$eval("[data-frankencoin-note-line]", (els) =>
    Object.fromEntries(els.map((e) => [e.getAttribute("data-frankencoin-note-line"), e.textContent ?? ""])),
  );
/** The overview once the live read has answered: no figure still a bar. */
const overviewReady = async () => {
  const drawn = await page
    .waitForSelector("[data-first-view-headlines], [data-first-view-outcome]", { timeout: READY_MS })
    .then(
      () => true,
      () => false,
    );
  const read = await page
    .waitForFunction(() => document.querySelector("[data-first-view-pending]") == null, null, { timeout: READY_MS })
    .then(
      () => true,
      () => false,
    );
  check(
    "ready: the overview is drawn and carries the chain read",
    drawn && read,
    drawn ? (read ? "" : `a figure is still pending after ${READY_MS / 1000}s`) : "no overview",
  );
};
const rowKinds = () =>
  page.$$eval("[data-event-id]", (els) => els.map((e) => (e.getAttribute("data-event-id") ?? "").split(":")[0]));

// The shared table's row, used to make the status claim per ROW instead of
// page-wide: the filter chip prints "Denied" too, so a page-wide match for the
// word would pass on a listing that ignored the param.
const ROW = "tr[data-position-row]";
const statusRows = async (word) =>
  (await page.locator(`${ROW} [data-col="status"]`).allInnerTexts()).filter((t) => t.includes(word)).length;
const countRows = () => page.locator(ROW).count();
const countDeniedRows = () => statusRows("Denied");

const noDollar = (name, text) => {
  const i = text.indexOf("$");
  check(
    `${name}: no '$' anywhere on the page`,
    i === -1,
    i !== -1 ? `found near: "${text.slice(Math.max(0, i - 40), i + 40).replace(/\n/g, " ")}"` : "",
  );
};

// ── Section 1 — the chain lane ────────────────────────────────────────────────
{
  const api = await (await hostFetch(`${base}/api/chain/frankencoin/position?position=${POSITION}`)).json();
  if (api.chainStale) throw new Error("chain overlay returned a stale stub — RPC down?");

  // THE POSITIVE CONTROL for this whole section. Every assertion below compares
  // the card against these chain values, so a subject that has been closed out,
  // repaid to zero, or answered as an empty stub would make each of them
  // vacuously satisfiable. Require a live, shaped subject FIRST.
  const alive =
    api.isClosed === false &&
    api.collateral > 0 &&
    api.minted > 0 &&
    api.liqPrice > 0 &&
    api.collateralSymbol === "cbBTC" &&
    api.hub === "v2";
  check(
    "chain overlay answers with a live open V2 cbBTC position (the section's control)",
    alive,
    `closed=${api.isClosed} collateral=${api.collateral} minted=${api.minted} liqPrice=${api.liqPrice} ${api.collateralSymbol} hub=${api.hub}`,
  );

  const collateral = compact(api.collateral);
  const minted = compact(api.minted);
  const liqPrice = compact(api.liqPrice);
  const headroom = api.collateral * api.liqPrice - api.minted;
  const interest = (api.annualInterestPPM / 10000).toFixed(2);
  const expiry = api.expiration > 0 ? formatDate(api.expiration) : null;
  const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const text = await textOf(`${EXPLORER}/${POSITION.toLowerCase()}`, "text=ZCHF", { ready: overviewReady });
  const coll = await headline("collateral");
  const debt = await headline("debt");
  check(
    `collateral renders (${collateral} under Collateral, off the chain read)`,
    new RegExp(`Collateral.*${rx(collateral)}`).test(coll) && /cbBTC/.test(coll),
    coll,
  );
  check(
    `debt renders (${minted} under Debt, off the chain read)`,
    new RegExp(`Debt.*${rx(minted)}`).test(debt) && /ZCHF/.test(debt),
    debt,
  );
  const price = await figure("Liquidation price");
  check(
    `owner-declared liq. price renders (${liqPrice} ZCHF/cbBTC, off the chain read)`,
    price.includes(liqPrice) && /ZCHF\/cbBTC/.test(price) && /owner-declared/i.test(price),
    price,
  );
  const mints = !api.mintingDisabledForGood && !api.expired;
  const room = await figure("Headroom");
  check(
    "headroom renders in ZCHF where the position can still mint",
    mints ? /ZCHF/.test(room) && (headroom < 0 || room.includes(compact(headroom))) : room === "",
    room,
  );
  // `formatDate(expiration)`, then `daysLeft`'s countdown.
  const expires = await figure("Expires");
  check(
    `expiry renders (${expiry ?? "no expiration"} under Expires, off expiration())`,
    expiry != null && new RegExp(`^${rx(expiry)}, (?:in [\\d,]+ days?|in less than a day|passed)$`).test(expires),
    expires,
  );
  const challenges = await figure("Challenges");
  check(
    "the challenges figure agrees with challengedAmount()",
    api.challengedAmount > 0 ? /running now$/i.test(challenges) : /^None$|none running$/.test(challenges),
    challenges,
  );
  const cautions = await page.$$eval("[data-notice-caution] [data-notice-line]", (els) =>
    els.map((e) => e.getAttribute("data-notice-line")),
  );
  check(
    "a running challenge or a passed expiry, and only those, draw the caution",
    cautions.includes("challenged") === api.challengedAmount > 0 && cautions.includes("expired") === !!api.expired,
    cautions.join(", "),
  );
  // The flows' bars in Chart are each in the side's token, in their spoken
  // names: no oracle prices cbBTC in ZCHF. The position today in full states the terms.
  await openPaneTab(page, "chart");
  const flows = await page
    .waitForFunction(
      (pane) => {
        const p = document.querySelector(pane);
        if (document.querySelector('[data-flows-read="failed"]')) return "failed";
        return p?.querySelector("[data-flow-headlines], [data-flow-side]") ? "drawn" : null;
      },
      PANE,
      { timeout: READY_MS },
    )
    .then(
      (h) => h.jsonValue(),
      () => "timeout",
    );
  const bars = await page
    .locator(`${PANE} [data-pane-flows] [role="img"]`)
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")).join("\n"));
  check(
    "lifetime flows carry native units (cbBTC + ZCHF)",
    flows === "drawn" &&
      /[\d.,]+( thousand| million)? cbBTC/.test(bars) &&
      /[\d.,]+( thousand| million)? ZCHF/.test(bars),
    `${flows}: ${bars}`,
  );
  await openStanding(page);
  const terms = await page
    .waitForSelector("[data-frankencoin-terms]", { state: "attached", timeout: 10000 })
    .then((el) => el.textContent())
    .catch(() => "");
  check(
    `the position today in full states the mint fee (${interest}% a year, off annualInterestPPM)`,
    !mints || new RegExp(`${rx(interest)}% a year`).test(terms ?? ""),
    terms ?? "",
  );
  noDollar("chain-lane detail", text);
  check("no 'health factor' vocabulary", !/health factor/i.test(text));
}

// ── Section 2 — the API-backed surfaces ───────────────────────────────────────
{
  // D. the listing, resting view (status=open server-side).
  const text = await textOf(EXPLORER, "text=ZCHF");
  const openRows = await statusRows("Open");
  check(
    "listing renders real open rows (Open status + Hub tag)",
    openRows > 0 && /Hub V[12]/.test(text),
    `${openRows} open rows`,
  );
  noDollar("listing", text);
  // The resting listing's denied count — the other half of the filter claim
  // below. Read here, while we are already on the unfiltered page.
  const restingDenied = await countDeniedRows();
  const restingRows = await countRows();

  // D. Closed with the Denied switch (`?status=closed&ended=denied`, ui-jobs
  // 805) drives the backend — denied rows only.
  //
  // The switch's own filter chip prints "Denied", so the claim is made per ROW
  // and paired with the resting listing: every filtered row is denied, at least
  // one is there to check, and the unfiltered page has none.
  await textOf(`${EXPLORER}?status=closed&ended=denied`, `${ROW}`);
  const deniedRows = await countRows();
  const deniedOutcomes = await countDeniedRows();
  check("Closed + Denied: the filtered listing renders rows at all", deniedRows > 0, `${deniedRows} rows`);
  check(
    "Closed + Denied: EVERY row is a denied outcome",
    deniedRows > 0 && deniedOutcomes === deniedRows,
    `${deniedOutcomes}/${deniedRows} rows read Denied`,
  );
  check(
    "Closed + Denied changes the set (the resting listing carries no denied rows)",
    restingRows > 0 && restingDenied === 0,
    `resting: ${restingDenied}/${restingRows} denied`,
  );

  // D. hub filter + the wire-casing regression: V1 rows must read Hub V1.
  const v1 = await textOf(`${EXPLORER}?hub=v1&status=all`, "text=Hub V1");
  check("hub=v1 filter renders Hub V1 rows (wire casing normalized)", /Hub V1/.test(v1) && !/Hub V2/.test(v1));

  // E. the 5-slice challenge position's detail page. Closed in Apr 2025, so
  // its figures are history and stay pinned.
  const t = await textOf(`${EXPLORER}/${FIVE_SLICE}`, "[data-frankencoin-note]", { ready: overviewReady });
  const ended = await outcome();
  check("the outcome is the challenge sale", /Challenge sale/.test(ended) && DATE_RX.test(ended), ended);
  const five = await noteLines();
  check(
    "the note tells the averted challenge from the one that sold collateral",
    /challenged 2 times/.test(five.challenges ?? "") &&
      /1 averted and 1 that sold collateral/.test(five.challenges ?? ""),
    five.challenges ?? "no challenge line",
  );
  const peakColl = await headline("peak-collateral");
  const peakDebt = await headline("peak-debt");
  check(
    "closed peaks render (2 WETH peak collateral, dash for never-minted)",
    /Peak collateral2(\.0+)?\s*2 WETH$/.test(peakColl) && /Peak debt.*—/.test(peakDebt),
    `${peakColl} | ${peakDebt}`,
  );
  check("Owner set at creation initialization row renders", /Owner set at creation/.test(t));
  // Each of the five settlements is a row beside a pane, named for what it is.
  // Beside a pane a list draws only the rows near the window once a row is
  // placed: the whole list is drawn for the count, and Sync goes back off.
  const whole = await drawWholeList(page).catch((e) => ({
    synced: false,
    complete: false,
    error: e.message.split("\n")[0],
  }));
  const settlements = await page.locator("[data-event-id]").filter({ hasText: "Auction settled" }).count();
  const rows = await page.locator("[data-event-id]").count();
  await restoreNearRows(page, whole.synced).catch(() => {});
  check(
    "Auction settlement reclassification renders",
    whole.complete === true && settlements === 5 && rows === 19,
    `${settlements} "Auction settled" row(s), ${rows} event rows${whole.complete ? "" : `; the list did not draw whole (${whole.error ?? `${whole.drawn} of ${whole.loaded}`})`}`,
  );
  // The control that lists the challenges: their rows and their sales' alone,
  // then every row again.
  const filter = page.locator("[data-frankencoin-challenge-filter]");
  const all = await rowKinds();
  await filter.click();
  await page.waitForSelector('[data-frankencoin-challenge-filter="on"]', { timeout: 10000 }).catch(() => {});
  const shown = await rowKinds();
  check(
    "Show the challenges leaves the challenges' rows and their settlements",
    shown.filter((k) => k.startsWith("challenge_")).length === 10 &&
      shown.filter((k) => k === "minting_update").length === 5 &&
      shown.length === 15,
    shown.join(", "),
  );
  // Challenge #8's first slice, 1.4 WETH: its number, its hub and its price.
  const slice = await page.$$eval("[data-event-id]", (els) =>
    els.map((e) => e.getAttribute("data-event-id") ?? "").filter((id) => /^challenge_succeeded:/.test(id)),
  );
  const first = slice.at(-1) ?? "";
  if (first) {
    await selectRow(page, first);
    await openPaneTab(page, "figures");
    const body = await figuresText(page, first);
    check("a slice names its challenge and hub (casing regression)", /#8/.test(body) && /Hub V1/.test(body), body);
    check(
      "a slice says who paid what in which token",
      /1,?704/.test(body) && /ZCHF/.test(body) && /1\.4/.test(body) && /WETH/.test(body),
      body,
    );
  } else check("a slice names its challenge and hub (casing regression)", false, "no Challenge Succeeded row");
  await filter.click();
  await page.waitForSelector('[data-frankencoin-challenge-filter="off"]', { timeout: 10000 }).catch(() => {});
  check("Show every event brings every row back", (await rowKinds()).length === all.length);
  noDollar("challenge detail", t);

  // F. the denied + forced-sale position. The denial comes from the index
  // (PositionDenied is not head-observable). The timeline head reads "Sold in
  // a forced sale".
  const d = await textOf(`${EXPLORER}/${DENIED_FORCED}`, "text=Sold in a forced sale", { ready: overviewReady });
  const deniedOutcome = await outcome();
  check(
    "denied outcome renders from the index (Outcome: Denied, its date)",
    /Denied/.test(deniedOutcome) && DATE_RX.test(deniedOutcome),
    deniedOutcome,
  );
  const deniedNote = await noteLines();
  check(
    "the note names the forced sale after the denial and its date",
    /A forced sale sold its collateral on/.test(deniedNote["denied-sold"] ?? "") &&
      DATE_RX.test(deniedNote["denied-sold"] ?? ""),
    JSON.stringify(deniedNote),
  );
  check("Forced Sale rows render", /Sold in a forced sale/.test(d));
  noDollar("denied/forced-sale detail", d);
}

// ── Section 3 — the system view ───────────────────────────────────────────────
{
  const t = await textOf(`${EXPLORER}/system`, "text=The franc");
  check("system: the franc renders (supply in ZCHF)", /ZCHF on Ethereum\s*\n\s*[\d.,]+[KMB]? ZCHF/.test(t));
  check(
    "system: the capital's two accounts + the pool render",
    /Equity \(FCS holders\)/.test(t) && /Borrowers' reserve/.test(t) && /Reserve pool, total/.test(t),
  );
  check(
    "system: FCS wrapping FPS one to one is stated",
    /FCS, the share token in Frankencoin['’]s docs, wraps FPS one to one/.test(t),
  );
  check("system: FPS price renders in ZCHF (never USD)", /FPS price\s*\n\s*[\d.,]+ ZCHF/.test(t));
  check("system: the Leadrate renders as a percent", /Base rate \(Leadrate\)\s*\n\s*[\d.]+%/.test(t));
  check(
    "system: the at-mint boundary is stated",
    /past mints\s*\n?\s*keep the rate of their own moment|past mints keep the rate/.test(t.replace(/\n/g, " ")),
  );
  check(
    "system: the book renders from the index (positions ever + open)",
    /Positions ever/.test(t) && /Open at head/.test(t),
  );
  check("system: the enforcement record renders", /Challenges ever/.test(t) && /forced sale/i.test(t));
  check("system: no collateral total is invented (counts, with the reason)", /no collateral total exists here/.test(t));
  // The block-clock icon stands in for the word (web f245752), so the number
  // starts its own line in innerText.
  check("system: chain snapshot stamp renders", /Chain snapshot ·\s*(?:block )?[\d,]+/.test(t));
  noDollar("system view", t);
}

await browser.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
