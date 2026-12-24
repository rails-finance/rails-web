#!/usr/bin/env node
// Since rails-ops decision 0018 a position LISTING states no liquidation risk;
// the position page is the one place a health factor (or borrow capacity) is
// stated, from a live read of the protocol's contracts on every visit. That is
// a promise the listing verifier cannot check — it reads routes, and the risk
// strip is drawn in the browser after the live read lands. This script opens
// one open, indebted position on each of the seven lanes in a real browser and
// asserts the strip is there.
// ----------------------------------------------------------------------------
//   1  the listing offers an open row with debt (the fixture is derived from
//      the route, never pasted; a lane with no indebted open row is INFO);
//   2  the position page draws the runway the lane prints from the live
//      read, as the position card's panel row: "Liquidates at $X" where one
//      collateral drives the line (the Aave family, Spark), "Liquidates on a
//      drop of N%" where several do or the protocol states a fall (Moonwell,
//      Morpho Blue, Compound V3; decision 0042 point 3);
//   3  the strip names its line — "Health factor" on the Aave family and Spark,
//      "Borrow capacity" on Moonwell, "Health factor" on Morpho Blue
//      (ui-jobs 628), "Borrowing limit" on
//      Compound V3 (web 6e63b8e);
//   4  the page carries no "could not be read" / "unavailable" wording, and the
//      browser logged no page error while drawing it. A React hydration
//      mismatch (#418 / #423) is reported as INFO, not FAIL: it was seen once
//      in three loads of the same Ethereum Aave V3 page on 2026-09-10 and is
//      timing-dependent (a relative "< 1 min ago" stamp rendered twice), so a
//      red here would flake; anything else the page throws is a FAIL.
//
// Per-lane row grammar (where the debt sits, and the page path). The fixture
// is the LARGEST debt on the page: a dust debt (0.004 USDe was the first row
// on Ethereum Aave V3 on 2026-09-10) renders "No debt" by the page's own rule.
//   aave-v3-base / seamless / aave-v3 : Σ reserves.debtBalanceRaw × price · wallet
//   spark / moonwell-base             : Σ borrows.amount × price · wallet
//   compound-base                     : −base.amount · account
//   morpho-base                       : borrowed.amount · owner / marketId
//
//   BASE=https://rails-web.vercel.app node scripts/verify/verify-position-page-risk-live.mjs
//
// ── PROVED IT CAN FAIL, 2026-09-10 ──────────────────────────────────────────
//   RUNWAY set to "from liquidationx" → FAIL 2 on all seven lanes (the
//   wording of that day; the card's runway row is "Liquidates at" since 0042). Picking the
//   FIRST indebted row instead of the largest → FAIL 2 on aave-v3 (the dust
//   wallet's page says "No debt"). Against production 2026-09-10 07:30 UTC:
//   28/28, one INFO (a hydration mismatch on the 139M-debt Aave V3 wallet, not
//   seen again on two reloads).

import { chromium } from "./lib/browser.mjs";
import { hostFetch } from "./lib/host.mjs";
import { openPositionCards } from "./lib/position-card.mjs";
import { drawsPane, OVERVIEW_ONLY } from "./lib/event-pane.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";

const BASE = process.env.BASE ?? "http://localhost:3762";
const PAGE = 40;
/** The runway row the position card draws from the live read, with its
 *  figure (see the header, check 2); the label's read-more name ("…,
 *  explain") may sit between. */
const RUNWAY = /Liquidates (?:at|on a drop of)[^$\d]{0,60}?(?:\$[\d.,]+[KMB]?|\d+%)/;

/** A row's debt in the loan asset's USD (or its own units where the lane
 *  quotes no price), from the row's own balances and prices. The largest
 *  indebted row is the fixture: a dust debt renders "No debt" by the page's
 *  own rule and draws no strip, which is correct and not what this checks. */
const px = (r, a) => Number(r.priceByAddress?.[a?.toLowerCase()] ?? r.priceByAddress?.[a] ?? 0);
const aaveDebt = (r) =>
  (r.reserves ?? []).reduce(
    (s, x) => s + (Number(x.debtBalanceRaw ?? 0) / 10 ** (x.decimals ?? 18)) * px(r, x.address),
    0,
  );
const borrowsDebt = (r) => (r.borrows ?? []).reduce((s, x) => s + Number(x.amount ?? 0) * (px(r, x.address) || 1), 0);

const LANES = [
  { api: "aave-v3-base", line: "Health factor", debt: aaveDebt, path: (r) => `/base/aave-v3/${r.wallet}` },
  { api: "seamless", line: "Health factor", debt: aaveDebt, path: (r) => `/base/seamless/${r.wallet}` },
  // The opened card's risk headline and the line under it (ui-jobs 209).
  // Moonwell's card states its runway as the docs' Credit remaining share, the
  // same figure as a drop to liquidation (ui-jobs 632): no separate drop row.
  {
    api: "moonwell-base",
    line: "Credit remaining",
    runway: /Credit remaining[^$\d−]{0,60}?(?:−?\d+\.\d%|below −[\d,]+%)/,
    debt: borrowsDebt,
    path: (r) => `/base/moonwell/${r.wallet}`,
  },
  {
    api: "compound-base",
    // The card's risk head in Compound's docs' word (ui-jobs 629).
    line: "Borrowing capacity used",
    debt: (r) => Math.max(0, -Number(r.base?.amount ?? 0)),
    path: (r) => `/base/compound-v3/${r.market}/${r.account}`,
  },
  {
    api: "morpho-base",
    // The card's risk head, as Morpho's docs name it (ui-jobs 628).
    line: "Health factor",
    debt: (r) => Number(r.borrowed?.amount ?? 0),
    path: (r) => `/base/morpho/${r.owner}/${r.marketId}`,
  },
  { api: "aave-v3", line: "Health factor", debt: aaveDebt, path: (r) => `/ethereum/aave-v3/${r.wallet}` },
  { api: "spark", line: "Health factor", debt: borrowsDebt, path: (r) => `/ethereum/spark/${r.wallet}` },
];
/** Every supplied and every borrowed reserve on the row is one token. */
const sameAsset = (r) => {
  const res = r.reserves ?? [];
  const s = res.filter((x) => (x.supplyBalanceRaw ?? "0") !== "0").map((x) => x.address?.toLowerCase());
  const d = res.filter((x) => (x.debtBalanceRaw ?? "0") !== "0").map((x) => x.address?.toLowerCase());
  return s.length === 1 && d.length === 1 && s[0] === d[0];
};
/** Below this the page may say "No debt" instead of drawing a strip. */
const DEBT_FLOOR = 1;

let passes = 0;
let failures = 0;
const check = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (cond) passes++;
  else failures++;
};
const info = (name, detail) => console.log(`INFO  ${name} — ${detail}`);

/** The open rows of one listing page, whatever envelope the lane answers in. */
async function openRows(api) {
  const res = await hostFetch(`${BASE}/api/${api}/positions?status=open&limit=${PAGE}`, { cache: "no-store" });
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const body = await res.json();
  const rows = Array.isArray(body.rows) ? body.rows : Array.isArray(body.data) ? body.data : null;
  if (!rows) return { error: "no rows array in the answer" };
  return { rows: rows.filter((r) => r.status === "open") };
}

console.log(`Position page risk strip, live — against ${BASE}\n`);

// A lane on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped (its page
// path, built from an empty row, names the chain).
const onShownChain = (lane) => shownRoute(lane.path({}));
const paused = LANES.filter((lane) => !onShownChain(lane));
if (paused.length)
  console.log(pausedReason(`skipped ${paused.length} lane(s) (${paused.map((l) => l.api).join(", ")})`));

const browser = await chromium.launch();
for (const lane of LANES.filter(onShownChain)) {
  const listing = await openRows(lane.api);
  if (listing.error) {
    check(`1  ${lane.api}: the listing answers`, false, listing.error);
    continue;
  }
  const row = listing.rows
    // An Aave-family account with one token on both sides draws no runway:
    // price cancels out of its health factor (lib/aave-v3/same-asset).
    .filter((r) => !sameAsset(r))
    .map((r) => ({ r, debt: lane.debt(r) }))
    .filter((x) => x.debt >= DEBT_FLOOR)
    .sort((a, b) => b.debt - a.debt)[0]?.r;
  if (!row) {
    info(`1  ${lane.api}: no open row with debt above ${DEBT_FLOOR} in the first ${PAGE}`, "nothing to open");
    continue;
  }
  const path = lane.path(row);
  check(
    `1  ${lane.api}: an open row with debt`,
    true,
    `${path} (debt ≈ ${Math.round(lane.debt(row)).toLocaleString("en-US")})`,
  );

  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  let navError = null;
  try {
    await page.goto(`${BASE}${path}`, { waitUntil: "networkidle", timeout: 120000 });
  } catch (e) {
    navError = String(e).split("\n")[0];
  }
  // The strip arrives with the live read; give a slow read a moment past idle.
  await page.waitForTimeout(3000);
  // A card with progressive disclosure draws its risk lines only once open.
  await openPositionCards(page);
  // The runway lands with the live read, which on a busy machine comes after
  // the idle (aave-v3 0x26a5…e95 on 26 Oct 2026): wait up to 30 s for it.
  await page
    .waitForFunction(
      ([src, pane, only]) =>
        pane
          ? /\d/.test(
              document.querySelector(`[data-first-view-figure^="Liquidates "]${only}`)?.lastElementChild?.innerText,
            )
          : new RegExp(src).test(document.body.innerText),
      [(lane.runway ?? RUNWAY).source, drawsPane(path), OVERVIEW_ONLY],
      { timeout: 30000 },
    )
    .catch(() => {});
  const text = (await page.evaluate(() => document.body.innerText)) ?? "";

  // A figure, not the words alone: "Liquidates at" also sits in read-mores. The
  // shared page's overview draws each figure in its own box, its label's tip
  // between the label and the figure, so the two are read from the box.
  const figure = drawsPane(path)
    ? await page.evaluate((only) => {
        const box = document.querySelector(`[data-first-view-figure^="Liquidates "]${only}`);
        return box ? `${box.getAttribute("data-first-view-figure")} ${box.lastElementChild?.innerText ?? ""}` : "";
      }, OVERVIEW_ONLY)
    : text;
  const hit = (lane.runway ?? RUNWAY).exec(figure);
  const at = hit ? hit.index : -1;
  const window = at >= 0 ? figure.slice(Math.max(0, at - 120), at + hit[0].length).replace(/\s+/g, " ") : "";
  check(
    `2  ${lane.api}: the page draws the Liquidates at / on a drop of figure`,
    at >= 0,
    navError ?? (at >= 0 ? `…${window}` : "absent"),
  );
  check(`3  ${lane.api}: the strip names its line`, text.includes(lane.line), lane.line);
  const wording = ["could not be read", "unavailable"].filter((w) => text.includes(w));
  const hydration = pageErrors.filter((e) => /React error #4(18|23)/.test(e));
  const thrown = pageErrors.filter((e) => !hydration.includes(e));
  if (hydration.length) info(`4  ${lane.api}: hydration mismatch (timing-dependent)`, hydration[0].slice(0, 120));
  check(
    `4  ${lane.api}: nothing unread, no page error`,
    wording.length === 0 && thrown.length === 0,
    wording.length ? `found "${wording.join('", "')}"` : thrown.length ? thrown[0].slice(0, 160) : "",
  );
  await page.close();
}
await browser.close();

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
