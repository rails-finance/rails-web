#!/usr/bin/env node
// The holder strip — a wallet search states the wallet's positions at a glance
// above its own cards (Polaris), and the Liquity V2 band on the wallet page a
// Liquity V2 wallet search opens (ui-jobs 738).
// ---------------------------------------------------------------------------
// One section per explorer, each asserting the same seven things in that
// explorer's own units:
//
//   a  the bare directory draws NO strip — it is not about a wallet;
//   b  a position-id search draws no strip either — one position is a card;
//   c  the wallet view: the counts line's own numbers equal the API's statuses;
//      the one-token leg (Polaris pETH, V2 BOLD) matches the RESTATED sum to the
//      character; the priced leg matches the restated Σ legs × feed within $1;
//      neither wears a ≈, as the cards below wear none (ui-jobs 737);
//   d  clicking a figure reveals a sentence;
//   e  a wallet holding more than one page states the count only — no legs, and
//      a footnote saying why (proved by rewriting the
//      wallet response's `pagination.total` to 21 on the wire);
//   f  a wallet holding nothing draws no strip at all;
//   g  the receipts: the adapters are called directly in a node child with
//      stubbed inputs, and each leg's kind / class / worked rows (amount,
//      price, amount × price, sum) are asserted against arithmetic this script
//      restates from the stub.
//
// THE EXPECTED VALUES ARE RESTATED HERE, never imported and never read off the
// page: Σ coll over the wallet's open rows, Σ debt × the market's own unit
// price. All from the same two responses each page reads — the wallet
// route and the price read — fetched by this script itself. Nothing is pinned:
// the feeds tick every block and the roster moves by the minute.
//
// The price read is taken BEFORE and AFTER the page is read, and a valued
// figure passes against either: the page read the feed at its own block, which
// may sit a block or two either side of this script's.
//
// claude-in-chrome cannot reach localhost — this script is the check.
// Run:  BASE=http://localhost:3414 node scripts/verify/verify-holder-strip.mjs
//
// ── PROVED IT CAN FAIL, 2026-09-10 ──────────────────────────────────────────
//   `lib/polaris/holder-strip.ts` had the priced debt leg doubled (`usd += 2 *
//   amount * unitUsd`) → P5a went red on the page ("≈ $338,095.31" against the
//   restated $169,047.66) and G1b went red at the adapter ("$100,000.00"
//   against the stub's restated $50,000.00). Reverted; the 38/38 run is the
//   reverted tree.

import { chromium } from "./lib/browser.mjs";
import { hostFetch } from "./lib/host.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { openListingSearch } from "./lib/listing-toolbar.mjs";

// The listing's own search: the wallet panel in the header draws a search
// input of its own, hidden until opened.
const LISTING_TOOLBAR = '[data-skel-section="listing-toolbar"]';

const BASE = process.env.BASE ?? "http://localhost:3000";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..", "..");

// The two wallets the plan pins as SHAPES, not as figures: Polaris's sample
// holds CDPs in both markets and has a closed and a liquidated one; V2's holds
// open troves on more than one branch (picked from the index below). Every
// number about them is read at run time.
const POLARIS_WALLET = "0xe5189941a0fa16a632a34deadefde4ea1090b724";
const V2_WALLET = await pickV2Wallet();
// An address no protocol has ever seen — the "nothing to summarise" case.
const EMPTY_WALLET = "0x00000000000000000000000000000000000dead0";

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};
const info = (name, detail) => console.log(`INFO  ${name} — ${detail}`);

async function api(path_, tries = 4) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    const res = await hostFetch(`${BASE}${path_}`).catch((e) => {
      last = e;
      return null;
    });
    if (res?.ok) return res.json();
    if (res) last = new Error(`${res.status} ${path_}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw last ?? new Error(`failed ${path_}`);
}

/** The V2 wallet is read from the index at run time: the pinned one
 *  (0x8b0a…3846, one trove on each branch) closed its last trove by 20 Oct 2026,
 *  and a wallet with nothing open draws a strip with no totals and no nearest
 *  trove, which is a different shape. The pick is the first page of open troves'
 *  owners, narrowed to one whose whole set fits on a page, with open troves on
 *  the most branches, then with ended ones to state alongside. */
async function pickV2Wallet() {
  const open = await api("/api/troves?status=active,zombie&limit=100");
  const owners = [...new Set((open.data ?? []).map((t) => t.owner).filter(Boolean))];
  let best = null;
  for (const owner of owners) {
    const held = await api(`/api/troves?ownerAddress=${owner}&limit=50`);
    const rows = held.data ?? [];
    const total = held.pagination?.total ?? rows.length;
    const openRows = rows.filter((t) => t.status === "open");
    const branches = new Set(openRows.map((t) => t.collateralType)).size;
    const ended = rows.length - openRows.length;
    if (total > 20 || openRows.length < 2 || branches < 2) continue;
    const score = branches * 10 + Math.min(ended, 5);
    if (!best || score > best.score) best = { owner, score, branches, ended, total };
  }
  if (!best) throw new Error("no V2 wallet on the first page of open troves holds open troves on two branches");
  console.log(
    `INFO  V2 wallet — ${best.owner}: ${best.total} troves, open on ${best.branches} branches, ${best.ended} ended`,
  );
  return best.owner;
}

// ── the app's own number grammar, restated ─────────────────────────────────
/** formatNumber: en-US decimal, three fraction digits at most. */
const fmtNum = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 3 });
/** formatUsdValue: "$" + en-US, exactly two fraction digits. */
const fmtUsd = (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const parseNum = (s) =>
  Number(
    String(s ?? "")
      .replace(/[$,]/g, "")
      .replace(/−/g, "-"),
  );

/** Read the strip off the page — its counts sentence, its legs and its
 *  footnote. Null when no strip is drawn. */
async function readStrip(page) {
  return page.evaluate(() => {
    const el = document.querySelector("[data-holder-strip]");
    if (!el) return null;
    const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim();
    const legs = {};
    for (const l of el.querySelectorAll("[data-holder-leg]")) {
      const kids = [...l.children];
      legs[l.getAttribute("data-holder-leg")] = {
        label: norm(kids[0]?.textContent),
        value: norm(l.querySelector('[data-figure^="holder-"]')?.textContent),
        // The figure in full (the headline is the card's compact one).
        exact: l.querySelector("[data-holder-value]")?.getAttribute("data-holder-value") ?? null,
        usd: norm(l.querySelector("[data-holder-usd]")?.textContent),
        footnote: norm(l.querySelector("[data-holder-footnote]")?.textContent),
      };
    }
    const noteEl = el.querySelector("[data-holder-note]");
    return {
      counts: norm(el.querySelector("[data-holder-counts]")?.textContent),
      attrs: {
        open: Number(el.getAttribute("data-holder-open")),
        closed: Number(el.getAttribute("data-holder-closed")),
        liquidated: Number(el.getAttribute("data-holder-liquidated")),
      },
      legs,
      note: noteEl ? norm(noteEl.textContent) : null,
    };
  });
}

/** Open a listing URL and wait for its rows + its one price side-fetch; a
 *  Liquity V2 wallet search redirects to the wallet page (ui-jobs 738), whose
 *  view is waited for in their place. */
async function openListing(context, url, { route } = {}) {
  const page = await context.newPage();
  if (route) await page.route(route.url, route.handler);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page
    .locator("tr[data-position-row], [data-wallet-view]")
    .first()
    .waitFor({ state: "visible", timeout: 120000 })
    .catch(() => {});
  // The price read lands after first paint; the strip appears with it.
  await page.waitForTimeout(3500);
  return page;
}

/** Type a wallet into the listing's search box — the path a reader takes, and
 *  the only one that makes the browser fetch the wallet's rows itself (a
 *  wallet URL opened cold is answered by SSR, which no page.route can reach).
 *  That is what lets the truncation case rewrite `pagination.total` on the
 *  wire. */
async function searchWallet(page, wallet) {
  // The search rests as an icon until pressed (N1.1, ui-jobs 801).
  const box = await openListingSearch(page, page.locator(LISTING_TOOLBAR));
  await box.click();
  await box.fill(wallet);
  // 300ms debounce, then the fetch, then the re-render.
  await page.waitForTimeout(4000);
}

/** Rewrite a listing response's `pagination.total` on the wire, leaving every
 *  row untouched — a wallet that holds more than one page, without needing one
 *  to exist. */
const inflateTotal = (matcher, total) => ({
  url: matcher,
  handler: async (route) => {
    const res = await route.fetch();
    const json = await res.json().catch(() => null);
    if (!json?.pagination) return route.fulfill({ response: res });
    json.pagination.total = total;
    return route.fulfill({ response: res, body: JSON.stringify(json) });
  },
});

console.log("The holder strip — a wallet search states its own positions at a glance\n");
console.log(`BASE ${BASE}\n`);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 } });

// ═══ POLARIS ═══════════════════════════════════════════════════════════════
console.log("── Polaris ──────────────────────────────────────────────────────");

const boardBefore = await api("/api/chain/polaris/markets?deployment=sepolia-2026-08");
const wallet = await api(`/api/polaris/positions?deployment=sepolia-2026-08&wallet=${POLARIS_WALLET}&limit=50`);
const pRows = wallet.data ?? [];
const pTotal = wallet.pagination?.total ?? 0;
check(
  "P0. the wallet route answers and the board is not stale",
  pRows.length > 0 && pTotal === pRows.length && boardBefore.chainStale === false,
  `${pRows.length} rows, total ${pTotal}, board @ ${boardBefore.blockNumber}`,
);

// ── the restated facts ─────────────────────────────────────────────────────
const pCounts = {
  open: pRows.filter((r) => r.status === "open").length,
  closed: pRows.filter((r) => r.status === "closed").length,
  liquidated: pRows.filter((r) => r.status === "liquidated").length,
};
const pOpen = pRows.filter((r) => r.status === "open");
const pColl = pOpen.reduce((s, r) => s + r.coll, 0);
const pDebtByMarket = new Map();
for (const r of pOpen) if (r.debt > 0) pDebtByMarket.set(r.market, (pDebtByMarket.get(r.market) ?? 0) + r.debt);

const boardOf = (board, m) => (board.markets ?? []).find((b) => b.market === m);
/** USDp is a dollar; GOLDp is a troy ounce of gold at the market's own feed. */
const unitUsd = (board, m) => (m === "usdp" ? 1 : (boardOf(board, m)?.price.xauUsd ?? null));
const pDebtUsd = (board) => [...pDebtByMarket].reduce((s, [m, amt]) => s + amt * unitUsd(board, m), 0);
const pCollUsd = (board) => pColl * (boardOf(board, "usdp")?.price.pethUsd ?? 0);
info(
  "P0 restated",
  `${pCounts.open} open / ${pCounts.closed} closed / ${pCounts.liquidated} liquidated; coll ${fmtNum(pColl)} pETH; debt ${fmtUsd(pDebtUsd(boardBefore))}`,
);

// ── a. the bare directory ──────────────────────────────────────────────────
{
  const page = await openListing(context, `${BASE}/sepolia/polaris`);
  check("P1a. the bare directory draws no holder strip", (await readStrip(page)) === null);
  await page.close();
}

// ── b. an id search ────────────────────────────────────────────────────────
{
  const someId = pOpen[0]?.cdpId;
  const page = await openListing(context, `${BASE}/sepolia/polaris?q=${someId}`);
  check("P1b. a position-number search draws no holder strip", (await readStrip(page)) === null, `q=${someId}`);
  await page.close();
}

// ── c + d. the wallet view ─────────────────────────────────────────────────
{
  const page = await openListing(context, `${BASE}/sepolia/polaris?q=${POLARIS_WALLET}`);
  const strip = await readStrip(page);
  const boardAfter = await api("/api/chain/polaris/markets?deployment=sepolia-2026-08");

  if (!check("P2. the wallet view draws the strip", strip != null, JSON.stringify(strip))) {
    await page.close();
  } else {
    // The counts sentence's OWN numbers, against the API's statuses: the CDP
    // sentence only, the first, since the other kinds' sentence follows it
    // ("It has closed 1 Stability Pool deposit", §1b).
    const cdpSaid = strip.counts.split(/\.(?:\s|$)/)[0];
    const said = {
      open: Number(
        /holds ([\d,]+) open positions?/.exec(cdpSaid)?.[1]?.replace(/,/g, "") ??
          (/holds no open positions/.test(cdpSaid) ? 0 : NaN),
      ),
      closed: Number(/has closed ([\d,]+)/.exec(cdpSaid)?.[1]?.replace(/,/g, "") ?? 0),
      liquidated: Number(/([\d,]+) (?:was|were) liquidated/.exec(cdpSaid)?.[1]?.replace(/,/g, "") ?? 0),
    };
    check(
      "P3a. the counts line states the API's own statuses",
      said.open === pCounts.open && said.closed === pCounts.closed && said.liquidated === pCounts.liquidated,
      `"${strip.counts}" vs API ${pCounts.open}/${pCounts.closed}/${pCounts.liquidated}`,
    );
    check(
      "P3b. …and the band carries the same counts as figures",
      strip.attrs.open === pCounts.open &&
        strip.attrs.closed === pCounts.closed &&
        strip.attrs.liquidated === pCounts.liquidated,
      JSON.stringify(strip.attrs),
    );

    // The collateral: one token, character for character, marked ≈ because each
    // row is its last touch's figure.
    check(
      "P4a. the total collateral is the restated Σ coll over the open rows, with no ≈ (the cards wear none, ui-jobs 737)",
      strip.legs.collateral?.exact === `${fmtNum(pColl)} pETH` && !/≈/.test(strip.legs.collateral?.value ?? ""),
      `shown "${strip.legs.collateral?.exact}" vs restated "${fmtNum(pColl)} pETH"`,
    );
    const collUsdShown = parseNum(strip.legs.collateral?.usd);
    check(
      "P4b. …with its value at the protocol's feed on the USD line beneath it, as the card draws it",
      [boardBefore, boardAfter].some((b) => Math.abs(collUsdShown - pCollUsd(b)) <= 1),
      `"${strip.legs.collateral?.usd}" vs restated ${fmtUsd(pCollUsd(boardBefore))}`,
    );

    // The debt: two units, so a valuation — marked ≈, legs named beneath.
    const debtShown = parseNum(strip.legs.debt?.exact);
    check(
      "P5a. the total debt is the restated Σ legs at the markets' own units, within $1, with no ≈",
      !/≈/.test(strip.legs.debt?.value ?? "") &&
        [boardBefore, boardAfter].some((b) => Math.abs(debtShown - pDebtUsd(b)) <= 1),
      `shown "${strip.legs.debt?.exact}" vs restated ${fmtUsd(pDebtUsd(boardBefore))}`,
    );
    const wantLegs = [...pDebtByMarket].map(
      ([m, amt]) => `${fmtNum(amt)} ${pOpen.find((r) => r.market === m).stableSymbol}`,
    );
    check(
      "P5b. …and names its legs in their own tokens beneath",
      wantLegs.every((l) => (strip.legs.debt?.footnote ?? "").includes(l)),
      `"${strip.legs.debt?.footnote}" wanted ${wantLegs.join(" + ")}`,
    );

    check(
      "P6c. the strip states no wallet-wide collateral ratio",
      !/wallet.{0,40}(collateral ratio|ratio of [\d.]+)/i.test(strip.counts + " " + JSON.stringify(strip.legs)),
    );

    // d. the figure opens a sentence.
    // The press goes to the inline figure: the stat column is full-width and
    // its centre lands beside the value, where RevealTip never fires (the
    // listing-ratio verifier learned this first). Tips open on a click since
    // `aa0ea5e`.
    await page.locator('[data-figure="holder-debt"] [data-holder-value]').first().click();
    await page.waitForTimeout(500);
    const tip = await page
      .locator('[role="tooltip"]')
      .first()
      .innerText()
      .catch(() => "");
    check(
      "P7. clicking the debt figure reveals a sentence saying what it leaves out",
      tip.replace(/\s+/g, " ").length > 40 && /left out/i.test(tip),
      tip.replace(/\s+/g, " ").slice(0, 120),
    );
    await page.close();
  }
}

// ── e. a wallet that does not fit one page ─────────────────────────────────
{
  const page = await openListing(context, `${BASE}/sepolia/polaris`, {
    route: inflateTotal("**/api/polaris/positions**", 51),
  });
  await searchWallet(page, POLARIS_WALLET);
  const strip = await readStrip(page);
  check(
    "P8. a wallet stated as holding 51 positions states the count only — no legs, and says why",
    strip != null &&
      Object.keys(strip.legs).length === 0 &&
      /51/.test(strip.counts) &&
      /up to 50 positions; this wallet holds 51 positions/.test(strip.note ?? ""),
    JSON.stringify(strip),
  );
  await page.close();
}

// ── f. a wallet holding nothing ────────────────────────────────────────────
{
  const page = await context.newPage();
  await page.goto(`${BASE}/sepolia/polaris?q=${EMPTY_WALLET}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForTimeout(5000);
  const body = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  check(
    "P9. a wallet holding nothing draws no strip — the empty state stands alone",
    (await readStrip(page)) === null && /No positions match/i.test(body),
    body.slice(0, 120),
  );
  await page.close();
}

// ═══ LIQUITY V2 ════════════════════════════════════════════════════════════
console.log("\n── Liquity V2 ───────────────────────────────────────────────────");

const oracleBefore = (await api("/api/oracle/liquity-v2")).data;
const troves = await api(`/api/troves?ownerAddress=${V2_WALLET}&limit=50`);
const vRows = troves.data ?? [];
const vTotal = troves.pagination?.total ?? 0;
check(
  "V0. the wallet route and the branch oracle both answer",
  vRows.length > 0 && vTotal === vRows.length && oracleBefore?.weth > 0,
  `${vRows.length} troves, total ${vTotal}, weth ${oracleBefore?.weth}`,
);

const vOpen = vRows.filter((t) => t.status === "open");
const vCounts = {
  open: vOpen.length,
  closed: vRows.filter((t) => t.status === "closed").length,
  liquidated: vRows.filter((t) => t.status === "liquidated").length,
};
const vDebt = vOpen.reduce((s, t) => s + t.debt.current, 0);
const vByBranch = new Map();
for (const t of vOpen) vByBranch.set(t.collateralType, (vByBranch.get(t.collateralType) ?? 0) + t.collateral.amount);
const priceOf = (oracle, ct) => oracle?.[ct.toLowerCase()] ?? null;
const vCollUsd = (oracle) => [...vByBranch].reduce((s, [ct, amt]) => s + amt * priceOf(oracle, ct), 0);
info(
  "V0 restated",
  `${vCounts.open} open / ${vCounts.closed} closed / ${vCounts.liquidated} liquidated; coll ${fmtUsd(vCollUsd(oracleBefore))}; debt ${fmtNum(vDebt)} BOLD`,
);

// ── a + b ──────────────────────────────────────────────────────────────────
{
  const page = await openListing(context, `${BASE}/ethereum/liquity-v2`);
  check("V1a. the bare directory draws no holder strip", (await readStrip(page)) === null);
  await page.close();
}
{
  const id = vOpen[0]?.id;
  const page = await openListing(context, `${BASE}/ethereum/liquity-v2?q=${id}`);
  check("V1b. a trove-id search draws no holder strip", (await readStrip(page)) === null, `q=${id}`);
  await page.close();
}

// ── c + d ──────────────────────────────────────────────────────────────────
// A wallet search on the listing opens the wallet page with Liquity V2 chosen
// (ui-jobs 738): the band is the Liquity V2 section's (W3), built from every
// row the wallet read carries, with no counts sentence; its counts are the
// strip's data attributes.
const V2_BAND = '[data-wallet-section="liquity-v2"] [data-holder-strip]';
{
  const page = await openListing(context, `${BASE}/ethereum/liquity-v2?q=${V2_WALLET}`);
  const landed = new URL(page.url());
  check(
    "V2a. a wallet search on the listing lands on /wallet/<wallet>?protocol=liquity-v2",
    landed.pathname === `/wallet/${V2_WALLET}` && landed.searchParams.get("protocol") === "liquity-v2",
    page.url(),
  );
  await page
    .locator(V2_BAND)
    .first()
    .waitFor({ state: "visible", timeout: 60000 })
    .catch(() => {});
  const strip = await readStrip(page);
  const oracleAfter = (await api("/api/oracle/liquity-v2")).data;

  if (!check("V2b. the wallet page's Liquity V2 section draws the band", strip != null, JSON.stringify(strip))) {
    await page.close();
  } else {
    check(
      "V3. the band's counts are the API's own statuses",
      strip.attrs.open === vCounts.open &&
        strip.attrs.closed === vCounts.closed &&
        strip.attrs.liquidated === vCounts.liquidated,
      `${JSON.stringify(strip.attrs)} vs API ${vCounts.open}/${vCounts.closed}/${vCounts.liquidated}`,
    );

    check(
      "V4. the total debt is the restated Σ debt over the open troves, with no ≈",
      strip.legs.debt?.exact === `${fmtNum(vDebt)} BOLD` && !/≈/.test(strip.legs.debt?.value ?? ""),
      `shown "${strip.legs.debt?.exact}" vs restated "${fmtNum(vDebt)} BOLD"`,
    );

    const collShown = parseNum(strip.legs.collateral?.exact);
    check(
      "V5a. the total collateral is the restated Σ branch × its price, within $1, with no ≈",
      !/≈/.test(strip.legs.collateral?.value ?? "") &&
        [oracleBefore, oracleAfter].some((o) => Math.abs(collShown - vCollUsd(o)) <= 1),
      `shown "${strip.legs.collateral?.exact}" vs restated ${fmtUsd(vCollUsd(oracleBefore))}`,
    );
    const wantBranches = [...vByBranch].map(([ct, amt]) => `${fmtNum(amt)} ${ct}`);
    check(
      "V5b. …and names each branch's own amount beneath",
      wantBranches.every((l) => (strip.legs.collateral?.footnote ?? "").includes(l)),
      `"${strip.legs.collateral?.footnote}" wanted ${wantBranches.join(" + ")}`,
    );

    await page.locator(`${V2_BAND} [data-figure="holder-collateral"] [data-holder-value]`).first().click();
    await page.waitForTimeout(500);
    const tip = await page
      .locator('[role="tooltip"]')
      .first()
      .innerText()
      .catch(() => "");
    check(
      "V7. clicking the collateral figure reveals a sentence saying what it is",
      tip.replace(/\s+/g, " ").length > 40 && /price/i.test(tip),
      tip.replace(/\s+/g, " ").slice(0, 120),
    );
    await page.close();
  }
}

// ── ui-jobs 737 on the wallet page: one Trove, one open plus one closed ─────
// The wallet page reads its rows server-side, so no page.route reaches them:
// the shapes are wallets the index holds, picked at run time, each with no
// Stability Pool deposit (a deposit counts in the band).
async function pickV2Shape(want) {
  const open = await api("/api/troves?status=active&limit=100");
  const owners = [...new Set((open.data ?? []).map((t) => t.owner).filter(Boolean))];
  for (const owner of owners) {
    const held = (await api(`/api/troves?ownerAddress=${owner}&limit=5`)).data ?? [];
    if (!want(held)) continue;
    const deposits = await api(`/api/liquity-v2/stability-pool?wallet=${owner}&limit=1`).catch(() => null);
    if ((deposits?.pagination?.total ?? 1) === 0) return owner;
  }
  return null;
}
const walletBand = async (wallet) => {
  const page = await openListing(context, `${BASE}/wallet/${wallet}?protocol=liquity-v2`);
  await page
    .locator('[data-wallet-section="liquity-v2"]')
    .first()
    .waitFor({ timeout: 60000 })
    .catch(() => {});
  const strip = await readStrip(page);
  const link = await page.locator("[data-holder-strip] [data-holder-wallet-link]").count();
  await page.close();
  return { strip, link };
};
{
  const one = await pickV2Shape((rows) => rows.length === 1 && rows[0].status === "open");
  if (!one) info("V10", "no wallet on the first page of open Troves holds one Trove and nothing else");
  else {
    const { strip } = await walletBand(one);
    check("V10. a wallet holding one Trove draws no band (its card says it all)", strip === null, one);
  }
}
{
  const pair = await pickV2Shape(
    (rows) =>
      rows.length === 2 &&
      rows.filter((t) => t.status === "open").length === 1 &&
      rows.some((t) => t.status === "closed"),
  );
  if (!pair) info("V11", "no wallet on the first page of open Troves holds one open and one closed Trove alone");
  else {
    // Totals need two open positions; the section's heading and cards state
    // the counts, so a band with neither draws nothing.
    const { strip, link } = await walletBand(pair);
    check(
      "V11. one open Trove and one closed: no totals, so no band on the wallet page",
      strip === null,
      `${pair} ${JSON.stringify(strip)}`,
    );
    check("V12. …and no wallet link: the page is the wallet's (N7.2)", link === 0, `${link} link(s)`);
  }
}

// ── typed search, and a wallet holding nothing ─────────────────────────────
{
  const page = await openListing(context, `${BASE}/ethereum/liquity-v2`);
  const box = await openListingSearch(page, page.locator(LISTING_TOOLBAR));
  await box.click();
  await box.fill(V2_WALLET);
  await page.waitForURL((u) => u.pathname.startsWith("/wallet/"), { timeout: 60000 }).catch(() => {});
  const landed = new URL(page.url());
  check(
    "V8. a wallet typed into the listing's search opens the wallet page, Liquity V2 chosen",
    landed.pathname === `/wallet/${V2_WALLET}` && landed.searchParams.get("protocol") === "liquity-v2",
    page.url(),
  );
  await page.close();
}
{
  const page = await context.newPage();
  await page.goto(`${BASE}/ethereum/liquity-v2?q=${EMPTY_WALLET}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForTimeout(5000);
  check("V9. a wallet holding nothing draws no strip", (await readStrip(page)) === null);
  await page.close();
}

await context.close();
await browser.close();

// ═══ g. the receipts ═══════════════════════════════════════════════════════
// A listing card's <Prov> is inert content (no inspector arms on a listing), so
// the receipts are asserted where they are BUILT: a node child strips the types,
// calls each adapter with a stubbed board / oracle, and this script restates the
// arithmetic from that same stub.
const PROBE = `
import { register } from "node:module";
import { pathToFileURL } from "node:url";
const ROOT = pathToFileURL(${JSON.stringify(REPO)} + "/").href;
const hook = \`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = \${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
\`;
register("data:text/javascript," + encodeURIComponent(hook));
const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
const { polarisHolderStrip } = await import(ROOT + "lib/polaris/holder-strip.ts");
const { liquityV2HolderStrip } = await import(ROOT + "lib/liquity-v2/holder-strip.ts");

const row = (market, cdpId, status, coll, debt) => ({
  market, cdpId, status, coll, debt,
  stableSymbol: market === "usdp" ? "USDp" : "GOLDp",
  collRaw: null, debtRaw: null, peakColl: coll, peakDebt: debt,
  owner: "0x1", liquidated: status === "liquidated", eventCount: 1, liqCount: 0, transferCount: 0,
  lastTs: 0, lastBlock: 0,
});
const board = {
  blockNumber: 1, chainStale: false,
  markets: [
    { market: "usdp", mcr: 1.15, defensiveMcr: 1.5, defensiveMode: false, interestRate: 0.03,
      price: { pethInDebt: 6000, pethUsd: 6000, xauUsd: null } },
    { market: "goldp", mcr: 1.15, defensiveMcr: 1.5, defensiveMode: false, interestRate: 0.02,
      price: { pethInDebt: 1.5, pethUsd: 6000, xauUsd: 4000 } },
  ],
};
const pRows = [row("usdp", "1", "open", 10, 30000), row("goldp", "2", "open", 2, 5), row("usdp", "3", "closed", 0, 0)];
// The wallet the search names is an argument (lib/polaris/holder-strip.ts).
const polaris = polarisHolderStrip(POLARIS_2026_08, pRows, 3, board, 20, 0, "0x1");
const polarisTruncated = polarisHolderStrip(POLARIS_2026_08, pRows, 21, board, 20, 0, "0x1");

const trove = (id, ct, coll, debt) => ({
  id, collateralType: ct, status: "open", isZombie: false,
  collateral: { amount: coll, amountRaw: "0", valueUsd: 0, symbol: ct, peakAmount: coll, peakAmountRaw: "0" },
  debt: { current: debt, currentRaw: "0", peak: debt, peakRaw: "0" },
  metrics: { collateralRatio: 0, interestRate: 5 },
  activity: { createdAt: 0, lastActivityAt: 0, lifetimeDays: 0, transactionCount: 1, redemptionCount: 0 },
  batch: { isMember: false, manager: null, managementFee: 0 },
  owner: "0x1", lastOwner: null, ownerEns: null,
});
const prices = { weth: 2000, wsteth: 2400, reth: 2200 };
const v2 = liquityV2HolderStrip([trove("0xaaaabbbbcccc", "WETH", 100, 100000), trove("0xddddeeeeffff", "rETH", 50, 50000)], 2, prices, 20, 0, "0x1");

const shape = (s) => ({
  countsLine: s.countsLine, counts: s.counts, truncated: s.truncated, note: s.note ?? null,
  positions: s.positions ?? null, wallet: s.wallet ?? null,
  legs: s.legs.map((l) => ({ id: l.id, value: l.value, approx: l.approx, tip: l.tip ?? null,
    footnote: l.footnote?.text ?? null, kind: l.prov.kind, pclass: l.prov.pclass, summary: l.prov.summary,
    inputs: (l.prov.inputs ?? []).map((i) => i.label + "=" + (i.value ?? "")), block: l.prov.source?.block ?? null,
    usd: l.figure?.usd ?? null,
    usdSummary: l.figure?.usdProv?.summary ?? null,
    usdInputs: (l.figure?.usdProv?.inputs ?? []).map((i) => i.label + "=" + (i.value ?? "")),
    usdBlock: l.figure?.usdProv?.source?.block ?? null })),
});
console.log("RESULT " + JSON.stringify({ polaris: shape(polaris), polarisTruncated: shape(polarisTruncated), v2: shape(v2) }));
`;
const probe = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "--eval", PROBE], {
  cwd: REPO,
  encoding: "utf8",
  timeout: 120000,
});
const probeLine = /RESULT (\{.*\})/.exec(probe.stdout ?? "");
console.log("\n── the receipts, at the adapters ────────────────────────────────");
if (!probeLine) {
  check("G0. the adapter probe runs", false, (probe.stderr ?? "").slice(-600));
} else {
  const got = JSON.parse(probeLine[1]);
  const leg = (s, id) => s.legs.find((l) => l.id === id);

  // Restated from the stub: 10 + 2 = 12 pETH; 30,000 USDp at $1 plus 5 GOLDp at
  // $4,000 = $50,000.
  check(
    "G1a. Polaris: the collateral leg is the emitted sum, no ≈, a last-touch tip, and its receipt is a chain fact",
    leg(got.polaris, "collateral").value === "12 pETH" &&
      leg(got.polaris, "collateral").approx === false &&
      /last touch/.test(leg(got.polaris, "collateral").tip ?? "") &&
      leg(got.polaris, "collateral").kind === "chain" &&
      leg(got.polaris, "collateral").pclass === "emitted",
    JSON.stringify(leg(got.polaris, "collateral")),
  );
  check(
    "G1b. Polaris: the priced debt leg is the restated $50,000, no ≈, on an oracle receipt working out both units at the board's block",
    leg(got.polaris, "debt").value === "$50,000.00" &&
      leg(got.polaris, "debt").approx === false &&
      leg(got.polaris, "debt").kind === "chain-derived" &&
      leg(got.polaris, "debt").pclass === "oracle" &&
      leg(got.polaris, "debt").block === 1 &&
      [
        "USDp amount=30,000 USDp",
        "USDp price=$1.00",
        "USDp amount × price=$30,000.00",
        "GOLDp amount=5 GOLDp",
        "GOLDp price=$4,000.00",
        "GOLDp amount × price=$20,000.00",
        "sum=$50,000.00",
      ].every((r) => leg(got.polaris, "debt").inputs.includes(r)) &&
      /1 USDp is counted as \$1/.test(leg(got.polaris, "debt").summary),
    JSON.stringify(leg(got.polaris, "debt")).slice(0, 260),
  );
  check(
    "G1d. Polaris: a wallet past one page states the count only, with no legs and no receipt to give",
    got.polarisTruncated.truncated === true &&
      got.polarisTruncated.legs.length === 0 &&
      /21/.test(got.polarisTruncated.countsLine) &&
      /up to 20 positions/.test(got.polarisTruncated.note ?? ""),
    JSON.stringify(got.polarisTruncated).slice(0, 200),
  );
  check(
    "G1e. Polaris: the counts sentence names the markets it actually spans",
    /2 open positions across both markets/.test(got.polaris.countsLine) && /has closed 1/.test(got.polaris.countsLine),
    got.polaris.countsLine,
  );

  // Restated from the stub: 100 × 2000 + 50 × 2200 = $310,000; debt 150,000
  // BOLD.
  check(
    "G2a. Liquity V2: the debt leg is the BOLD sum, no ≈, a last-event tip, on a chain receipt; its USD line says 1 BOLD is counted as $1",
    leg(got.v2, "debt").value === "150,000 BOLD" &&
      leg(got.v2, "debt").approx === false &&
      leg(got.v2, "debt").usd === 150000 &&
      /1 BOLD is counted as \$1/.test(leg(got.v2, "debt").usdSummary ?? "") &&
      /last event/.test(leg(got.v2, "debt").tip ?? "") &&
      leg(got.v2, "debt").kind === "chain",
    JSON.stringify(leg(got.v2, "debt")).slice(0, 200),
  );
  check(
    "G2b. Liquity V2: the priced collateral leg is the restated $310,000, no ≈, each branch's amount × price worked out and summed",
    leg(got.v2, "collateral").value === "$310,000.00" &&
      leg(got.v2, "collateral").approx === false &&
      leg(got.v2, "collateral").kind === "chain-derived" &&
      leg(got.v2, "collateral").pclass === "oracle" &&
      [
        "WETH amount=100 WETH",
        "WETH price=$2,000.00",
        "WETH amount × price=$200,000.00",
        "rETH amount=50 rETH",
        "rETH price=$2,200.00",
        "rETH amount × price=$110,000.00",
        "sum=$310,000.00",
      ].every((r) => leg(got.v2, "collateral").inputs.includes(r)) &&
      /names no block/.test(leg(got.v2, "collateral").summary),
    JSON.stringify(leg(got.v2, "collateral")).slice(0, 260),
  );
  check(
    "G2d. Liquity V2: the branch legs are named largest first",
    leg(got.v2, "collateral").footnote === "100 WETH · 50 rETH",
    leg(got.v2, "collateral").footnote,
  );
  check(
    "G3. the band knows the positions it is about and the wallet it links (ui-jobs 737)",
    got.v2.positions === 2 && got.v2.wallet === "0x1" && got.polaris.positions === 3 && got.polaris.wallet === "0x1",
    JSON.stringify({ v2: [got.v2.positions, got.v2.wallet], polaris: [got.polaris.positions, got.polaris.wallet] }),
  );
}

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — a wallet search states its own positions, and says what it never states`,
);
process.exit(failures ? 1 : 0);
