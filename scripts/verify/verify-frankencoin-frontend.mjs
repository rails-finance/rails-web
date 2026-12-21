// Live frontend verification for the Frankencoin explorer.
// Run: node scripts/verify/verify-frankencoin-frontend.mjs [port]
//
// SECTION 1 — the chain lane, against a REAL open V2 position:
//   A. the chain-overlay card renders collateral / minted / liq. price /
//      expiry in NATIVE units (values cross-checked against the overlay API);
//   B. the ANTI-DOLLAR check — no "$" appears anywhere in the page's visible
//      text (Frankencoin is oracle-free; nothing here may be priced in USD);
//   C. the risk grammar renders WITHOUT a health factor.
//
// SECTION 2 — the API-backed surfaces, against the LIVE index:
//   D. the listing renders real rows (native units, no dollars) and the
//      status / hub filters drive the backend;
//   E. the detail page of the known 5-slice V1 challenge position renders the
//      forensics card grouped by (hub, challenge number) — both verdicts, the
//      slice roster, the Hub V1 tag (the wire spells hub_version "V1" — the
//      casing regression), the "Owner set at creation" initialization row, the
//      Auction Settlement reclassification, and the closed card's peaks;
//   F. the denied + forced-sale position renders its denied lifecycle and
//      Forced Sale rows.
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
//   • THE VOCABULARY. `5f9b4e1e` gave the roster one card vocabulary: the
//     position card's "Minted" became "Debt", the closed card's "Highest
//     recorded mint" became "Highest recorded debt", and a denied position
//     became a terminal card — a CLOSED pill with an `Outcome / Denied` row
//     rather than a DENIED lifecycle pill. Three checks were asserting copy the
//     roster had deliberately retired.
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
import { chromium } from "playwright";
import { CLOSED_GROUP, HEADER_IN_GROUP, openGroup } from "./lib/group-rows.mjs";
import { openPositionCards } from "./lib/position-card.mjs";
import { bypassHeaders, hostFetch } from "./lib/host.mjs";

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
const page = await browser.newPage({ extraHTTPHeaders: bypassHeaders(base) });

// How long a page may take to draw the chain overlay and the flows panel
// before the read is called early and the run says so.
const READY_MS = 45_000;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

/** `formatCompact` (lib/shared/format-compact.ts), restated: the card draws
 *  Collateral and Debt through `AssetAmount` and the liquidation price through
 *  `AmountText format="compact"`, both of which call it with the bare value.
 *  The verifier runs under plain node, which cannot load that module (it is
 *  TypeScript importing `../utils/format` without an extension), so the rule
 *  is written out here; a change to the house rule turns this red.
 *
 *    from 1,000   one decimal with K, M, B, T or Q, a figure that rounds to
 *                 1,000.0 of a unit read in the next unit up
 *    below 1,000  two decimals ("174.27")
 *    under 0.01   three significant digits, "<0.000001" below that
 *                 (`formatTinyNonZero`, lib/utils/format.ts) */
const UNITS = [
  [1e15, "Q"],
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];
const compact = (n) => {
  if (!Number.isFinite(n)) return String(n);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const one = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  for (let i = 0; i < UNITS.length; i++) {
    const [size, suffix] = UNITS[i];
    if (abs < size) continue;
    const scaled = Math.round((abs / size) * 10) / 10;
    if (scaled >= 1000 && i > 0) return `${sign}${one(abs / UNITS[i - 1][0])}${UNITS[i - 1][1]}`;
    return `${sign}${one(scaled)}${suffix}`;
  }
  if (abs > 0 && abs < 0.01)
    return abs < 1e-6 ? `${sign}<0.000001` : n.toLocaleString("en-US", { maximumSignificantDigits: 3 });
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** `formatDate` (lib/date.ts), restated: "31 Mar 2027" in UTC, from the
 *  house month table. */
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const formatDate = (seconds) => {
  const d = new Date(seconds * 1000);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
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
  // A position card draws closed (ui-jobs 209); its lines are in the opened layer.
  await openPositionCards(page);
  // A panel figure is drawn from the index view too, before the chain read
  // lands: this wait says the card is up, and `ready` says the overlay is.
  await page
    .locator("[data-position-panel] [data-panel-figure]")
    .first()
    .waitFor({ timeout: 30000 })
    .catch(() => {});
  // A page whose checks read late-drawing parts waits on their signals here.
  if (ready) await ready();
  const text = await page.evaluate(() => document.body.innerText);
  // TEXT_DIR=<dir> keeps each page's text, to read a failed check against.
  if (process.env.TEXT_DIR)
    writeFileSync(`${process.env.TEXT_DIR}/${path.replace(/[^a-z0-9]+/gi, "_").slice(0, 80)}.txt`, text);
  return text;
}

// The shared listing-row anchor, used to make the status claim per ROW instead
// of page-wide — the filter chip prints "Denied" too, so a page-wide
// match for the word would pass on a listing that ignored the param.
const ROW = 'a[class~="group/listing-row"]';
const countRows = () => page.locator(ROW).count();
const countDeniedRows = async () =>
  (await page.locator(ROW).allInnerTexts()).filter((t) => /Outcome\s*\n?\s*Denied\b/.test(t)).length;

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
  // The card prints the price through the house compact rule too ("50.0K"),
  // read 2026-10-20 (ui-jobs 339; capital K since web `4e4d3007`).
  const liqPrice = compact(api.liqPrice);
  const interest = (api.annualInterestPPM / 10000).toFixed(2);
  const expiry = api.expiration > 0 ? formatDate(api.expiration) : null;

  // The page draws twice: first from the index row the server seeds
  // (`viewFromSummary`: no expiration, no interest), then from the chain
  // overlay once its read lands (`viewFromChain`). Only the chain view builds
  // the panel's Interest and Expires rows (frankencoin-position-card.tsx), so
  // `[data-panel-row="expiry"]` marks the overlay applied. The Lifetime flows
  // panel waits on the same read (`liveSettled`) and draws its sides
  // (`[data-flow-headlines]` or `[data-flow-side]`) once its replay is done,
  // or `[data-flows-read="failed"]`. Each wait is bounded and a miss is a
  // FAIL, so a red read early says so beside the checks it starves.
  const ready = async () => {
    const overlay = await page
      .locator('[data-position-panel] [data-panel-row="expiry"]')
      .first()
      .waitFor({ state: "attached", timeout: READY_MS })
      .then(
        () => true,
        () => false,
      );
    check(
      "ready: the card carries the chain overlay (its Expires row)",
      overlay,
      overlay ? "" : `no [data-panel-row="expiry"] after ${READY_MS / 1000}s: the card still draws the index view`,
    );
    const flows = await page
      .waitForFunction(
        () => {
          const p = document.querySelector("[data-lifetime-flows-panel]");
          if (!p) return null;
          if (p.querySelector('[data-flows-read="failed"]')) return "failed";
          return p.querySelector("[data-flow-headlines], [data-flow-side]") ? "drawn" : null;
        },
        null,
        { timeout: READY_MS },
      )
      .then(
        (h) => h.jsonValue(),
        () => "timeout",
      );
    check(
      "ready: the Lifetime flows panel has drawn its sides",
      flows === "drawn",
      flows === "failed"
        ? "the panel says its flow history was not read"
        : flows === "timeout"
          ? `no drawn sides after ${READY_MS / 1000}s: the panel is still reading, or drew nothing`
          : "",
    );
  };
  const text = await textOf(`${EXPLORER}/${POSITION.toLowerCase()}`, "text=ZCHF", { ready });

  const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  check(
    `collateral renders (${collateral} under Collateral, off the chain read)`,
    new RegExp(`Collateral\\s*\\n\\s*${rx(collateral)}\\b`).test(text),
  );
  // `5f9b4e1e` gave the roster one card vocabulary and this label became "Debt";
  // the ZCHF denomination stays on the line beneath it.
  check(
    `debt renders (${minted} under Debt, off the chain read)`,
    new RegExp(`Debt\\s*\\n\\s*${rx(minted)}\\b`).test(text) && /minted ZCHF/.test(text),
  );
  // The Lifetime flows panel (in place of the tower) heads each side in its
  // own token: no oracle prices cbBTC in ZCHF.
  check(
    "lifetime flows carry native units (cbBTC + ZCHF)",
    // The panel's head carries the "Today" stop of its scrubber between the
    // title and the first side (read 2026-10-20).
    /Lifetime flows[\s\S]{0,60}?[\d.,]+[KMB]? cbBTC\s*\n\s*Collateral\s*\n\s*[\d.,]+[KMB]? ZCHF\s*\n\s*Debt/i.test(
      text,
    ),
  );
  check(
    `owner-declared liq. price renders (${liqPrice} ZCHF/cbBTC, off the chain read)`,
    new RegExp(`${rx(liqPrice)}(\\.\\d+)?\\s*ZCHF/cbBTC`).test(text) && /owner-declared/i.test(text),
  );
  // The panel's Expires row: `formatDate(expiration)`, then `daysLeft`'s
  // countdown ("in 102 days", "in 1 day", "in less than a day", "passed").
  check(
    `expiry renders (${expiry ?? "no expiration"} under Expires, off expiration())`,
    expiry != null &&
      new RegExp(`Expires[\\s\\S]{0,80}?${rx(expiry)}, (?:in \\d+ days?|in less than a day|passed)\\b`).test(text),
  );
  // Newcomer round 2 (web 26cd5a8) words the rate as charged at each mint.
  check(
    `interest renders (${interest}% charged at each mint, off annualInterestPPM)`,
    new RegExp(`${rx(interest)}% a year`).test(text) && /charged at each mint/i.test(text),
  );
  // The two-axis pill rule: the DETAIL page carries the neutral mode word;
  // the green Open lifecycle dot is the listing's (checked in Section 2). The
  // word is the card's status dot's `title`; the position heading draws no
  // status (Miles, 18 Dec 2026).
  const detailStatus = await page.evaluate(() =>
    [...document.querySelectorAll("[data-position-card-shell] [data-card-status-dot]")].map(
      (e) => e.getAttribute("title") ?? e.getAttribute("data-status-word") ?? "",
    ),
  );
  // No status is drawn on a position page; a dot, where drawn, reads the mode word.
  if (detailStatus.length === 0) console.log("INFO  detail status pill NOT ASSERTED — the page draws no status");
  else
    check(
      "detail status pill is the neutral mode word (Minting)",
      detailStatus.some((w) => /^Minting\b/.test(w)),
      detailStatus.join(", "),
    );
  noDollar("chain-lane detail", text);
  check("no 'health factor' vocabulary", !/health factor/i.test(text));
}

// ── Section 2 — the API-backed surfaces ───────────────────────────────────────
{
  // D. the listing, resting view (status=open server-side).
  const text = await textOf(EXPLORER, "text=ZCHF");
  // The lifecycle pill is a status dot since ui-jobs 856.
  const openDots = await page.locator(`${ROW} [data-card-status-dot="open"]`).count();
  check(
    "listing renders real open rows (Open status dot + Hub tag)",
    openDots > 0 && /Hub V[12]/.test(text),
    `${openDots} open dots`,
  );
  noDollar("listing", text);
  // The resting listing's denied count — the other half of the filter claim
  // below. Read here, while we are already on the unfiltered page.
  const restingDenied = await countDeniedRows();
  const restingRows = await countRows();

  // D. Closed with the Denied switch (`?status=closed&ended=denied`, ui-jobs
  // 805) drives the backend — denied rows only.
  //
  // ⚠️ `5f9b4e1e` made a denied position a TERMINAL card: it carries the shared
  // CLOSED pill and an `Outcome / Denied` row, not a DENIED lifecycle pill. So
  // the old `/\bDENIED\b/` assertion was testing retired copy. Its obvious
  // replacement is worse than useless: the word "Denied" is printed by the
  // switch's filter CHIP itself, so a page-wide search for "Denied" passes on a
  // listing that ignored the param entirely. The claim is made per ROW instead,
  // and paired with the resting listing so it is a CHANGE of set, not a state:
  // every row on the filtered page is denied, at least one row is there to
  // check, and the unfiltered page has none.
  await textOf(`${EXPLORER}?status=closed&ended=denied`, `${ROW}`);
  const deniedRows = await countRows();
  const deniedOutcomes = await countDeniedRows();
  check("Closed + Denied: the filtered listing renders rows at all", deniedRows > 0, `${deniedRows} rows`);
  check(
    "Closed + Denied: EVERY row is a denied outcome",
    deniedRows > 0 && deniedOutcomes === deniedRows,
    `${deniedOutcomes}/${deniedRows} rows carry Outcome · Denied`,
  );
  check(
    "Closed + Denied changes the set (the resting listing carries no denied rows)",
    restingRows > 0 && restingDenied === 0,
    `resting: ${restingDenied}/${restingRows} denied`,
  );

  // D. hub filter + the wire-casing regression: V1 rows must read Hub V1.
  const v1 = await textOf(`${EXPLORER}?hub=v1&status=all`, "text=Hub V1");
  check("hub=v1 filter renders Hub V1 rows (wire casing normalized)", /Hub V1/.test(v1) && !/Hub V2/.test(v1));

  // E. the 5-slice challenge position's detail page.
  const t = await textOf(`${EXPLORER}/${FIVE_SLICE}`, "text=Challenge history");
  check("forensics card renders", /Challenge history/.test(t) && /2 challenges/.test(t));
  check("groups keyed by (hub, challenge number)", /Challenge #0/.test(t) && /Challenge #8/.test(t));
  check("group hub tag says Hub V1 (casing regression)", /Hub V1/.test(t) && !/Hub V2/.test(t));
  check("both verdicts render (AVERTED + SUCCEEDED)", /AVERTED/.test(t) && /SUCCEEDED/.test(t));
  check("5 succeeded slices grouped under one challenge", /5 slices \(one settlement per bid/.test(t));
  check("slice copy says who paid what in which token", /paid\s+1,?704\.\d+\s*ZCHF for 1\.4\s*WETH/.test(t));
  // Newcomer round 2 (web 26cd5a8) states the outcome as a sentence.
  check("two-axis outcome line renders", /The position is closed\.|remains open/.test(t));
  check("Owner set at creation initialization row renders", /Owner set at creation/.test(t));
  // The 5 slices collapse into one run row (10 events: a Challenge Succeeded
  // and its Auction Settlement echo per bid). Since ui-jobs 250 (`9301aba`)
  // the row is a group frame (lib/group-rows.mjs): its header is named "5
  // auction slices, 7 Apr 2025 to 8 Apr 2025: sold 2 WETH, raised 2,435 ZCHF",
  // its text the spine's two sums and "Auction 5" (the count a chip since
  // ui-jobs 331), and its ⋮ "Show 10
  // grouped events" opens the members. Pinned from the live page; the auction
  // closed in Apr 2025, so its sums (the five slices above added up) cannot move.
  const runFrame = page.locator(CLOSED_GROUP, {
    has: page.locator(`${HEADER_IN_GROUP}[aria-label^="5 auction slices,"]`),
  });
  const runCount = await runFrame.count();
  const runLabel =
    runCount === 1 ? ((await runFrame.locator(HEADER_IN_GROUP).first().getAttribute("aria-label")) ?? "") : "";
  const runText = runCount === 1 ? (await runFrame.innerText()).replace(/\s+/g, " ").trim() : "";
  const rowsCollapsed = await page.locator("[data-event-id]").count();
  check(
    "auction run card collapses the settlement echoes",
    runCount === 1 &&
      /: sold 2 WETH, raised 2,435 ZCHF$/.test(runLabel) &&
      // The header's text since ui-jobs 331: the bracket numbers, then the
      // spine's two sums in either order, then the count chip.
      /(^|\s)(2 2\.4K|2\.4K 2) Auction 5\b/.test(runText) &&
      !/Auction settled/.test(t) &&
      rowsCollapsed === 9,
    `${runCount} run row(s), label "${runLabel}", text "${runText}", ${rowsCollapsed} event rows at rest (19 events, 10 of them inside the run)`,
  );
  // A missing run card already failed above — the open must not turn that
  // one cause into a crash that discards every later check.
  let expanded = "";
  if (runCount === 1) await openGroup(page, runFrame.first());
  for (let attempt = 0; attempt < 12; attempt++) {
    expanded = await page.evaluate(() => document.body.innerText);
    if (/Auction settled/.test(expanded)) break;
    await page.waitForTimeout(400);
  }
  // The timeline head reads "Auction settled" since ui-jobs 367. A row draws
  // its word twice (the spine's node and T1's line), so
  // the rows are counted, not the words.
  const settlements = await page.locator("[data-event-id]").filter({ hasText: "Auction settled" }).count();
  const rowsExpanded = await page.locator("[data-event-id]").count();
  check(
    "Auction settlement reclassification renders (expanded run)",
    settlements === 5 && rowsExpanded === 19,
    `${settlements} "Auction settled" row(s), ${rowsExpanded} event rows once expanded`,
  );
  // `5f9b4e1e` renamed the closed card's mint peak to the vocabulary's debt
  // peak, "Peak debt" since ui-jobs 809. The FIGURES stay pinned here
  // because this record closed in Apr 2025: a finished position's peaks are
  // history and cannot move under the check the way an open position's can.
  check(
    "closed card peaks render (2 WETH peak collateral, dash for never-minted)",
    /Peak collateral\s*\n\s*2\b/.test(t) && /Peak debt\s*\n\s*—/.test(t),
  );
  noDollar("challenge detail", t);

  // F. the denied + forced-sale position. The card's outcome
  // (frankencoin-position-card.tsx, `outcome`) states the word "Denied" over
  // the denial's date and "Expiry <date>", and its `Then` cell "Forced sale"
  // over the sale's date. The denial comes from the index (PositionDenied is
  // not head-observable). The timeline head reads "Sold in a forced sale".
  const d = await textOf(`${EXPLORER}/${DENIED_FORCED}`, "text=Sold in a forced sale");
  const cell = (head) =>
    page
      .locator(`[data-position-card-shell] [data-card-head="${head}"]`)
      .first()
      .innerText({ timeout: 10000 })
      .catch(() => "");
  const outcomeCell = await cell("outcome");
  const thenCell = await cell("extra");
  check(
    "denied outcome renders from the index (Outcome: Denied, its date)",
    /^\s*Denied\s*$/m.test(outcomeCell) && DATE_RX.test(outcomeCell),
    JSON.stringify(outcomeCell.replace(/\s+/g, " ").trim()),
  );
  check(
    "the outcome's Then cell names the forced sale and its date",
    /\bThen\b/i.test(thenCell) && new RegExp(`Forced sale\\s*\\n\\s*${DATE_RX.source}`).test(thenCell),
    JSON.stringify(thenCell.replace(/\s+/g, " ").trim()),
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
