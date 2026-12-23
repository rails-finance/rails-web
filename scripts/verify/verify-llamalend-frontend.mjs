// Live in-browser + wire verification of the LlamaLend frontend against a dev
// server pointed at the REAL rails-server backend (live on the onboarding box —
// 614,179 rows at onboarding, across every market from Curve's three
// factories; verify-llamalend-replay green live) plus live chain reads for the
// markets view and the per-position soft-liq lane.
//   BASE=http://localhost:3000 node scripts/verify/verify-llamalend-frontend.mjs
// BASE defaults to :3789; set it to whichever port the dev server is on. The
// market count deliberately is NOT stated here — it was "59" and went stale
// within days, which is the same rot this file's assertions were rewritten to
// stop asserting.
// Assertions that could fail; real figures + EXACT wire values throughout
// (the Frankencoin lesson: assert what the wire says, never what the doc
// implied).

import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { firstPaneRow, openPaneTab, PANE, paneBody, rowById, selectRow, ungroupBesidePane } from "./lib/event-pane.mjs";

import { BASE, hostFetch, bypassHeaders } from "./lib/host.mjs";
// The chain-scoped explorer route (rails-ops decision 0016). `/llamalend` is a
// 308 to this, and a cold `networkidle` navigation across that hop times out.
const EXPLORER = "/ethereum/llamalend";
// ⚠️ THE SOFT-LIQ SUBJECT IS DISCOVERED, NOT PINNED — see `findSoftLiq()`. The
// position pinned here in July (0x4e59…5c67 / 0xa6fb…28f0, ~918,706 crvUSD
// converted) has since repaid: the chain read answers `hasLoan:false` for it,
// so the listing row and the whole soft-liq surface it was gating are gone. A
// soft-liquidating position is a live chain STATE, not an identity — it is
// exactly the kind of fixture the next price move invalidates — so the subject
// is found at run time and NO EVIDENCE is reported when there is none.
// One position carrying BOTH a self-liquidation and a partial third-party
// hard liquidation (found on the live wire).
const LIQCASE = {
  controller: "0x652aea6b22310c89dcc506710cad24d2dba56b11",
  user: "0x9c283aa6b1e6676b5ded6c2a6242a80589c59112",
};
// A borrow with borrowed_amount="0" — the add-collateral rendering.
const ADDCOLL = {
  controller: "0x4e59541306910ad6dc1dac0ac9dfb29bd9f15c67",
  user: "0x2618f4c64805526a3092d41f25597ccfe4dd8216",
};

// Facts read off the wire, shared with the browser section below so the page
// is asserted AGAINST THE BACKEND rather than against numbers frozen into this
// file. Every hard-coded census here rotted within days of being written —
// LlamaLend V2 launched and a 60th market appeared — and a guard whose
// baseline rots gets deleted rather than updated (this file was, in fact,
// found as an unstaged deletion).
const WIRE = {};

/** The visible text, then the whole text without scripts. */
const wholeText = (pg) =>
  pg.evaluate(() => {
    const body = document.body.cloneNode(true);
    for (const s of body.querySelectorAll("script, style")) s.remove();
    return `${document.body.innerText}\n${body.textContent}`;
  });

/** A figure of the overview by its label: its value's text, "" where the
 *  overview states none. */
const figureText = (pg, label) =>
  pg.$eval(`[data-first-view-figure="${label}"] > :last-child`, (el) => el.textContent ?? "").catch(() => "");
/** The notice's sentences, by id. */
const noticeOf = (pg) =>
  pg.$$eval("[data-notice-line]", (els) =>
    Object.fromEntries(els.map((e) => [e.getAttribute("data-notice-line"), e.textContent ?? ""])),
  );
/** The Band state figure's tip, opened from its label: it carries the
 *  soft-liquidation multiple ("1.128×"). */
async function bandStateTip(page) {
  await page.click('[data-first-view-figure="Band state"] [data-reveal-tip]').catch(() => {});
  const text = await page
    .waitForSelector('[role="tooltip"]', { timeout: 10000 })
    .then((el) => el.textContent())
    .catch(() => "");
  await page.keyboard.press("Escape").catch(() => {});
  return /[\d.,]+×[\s\S]{0,60}the price where this position/.test(text ?? "");
}
/** The rows' ids, newest first as the page lists them. */
const rowIds = (pg) => pg.$$eval("[data-event-id]", (rows) => rows.map((r) => r.getAttribute("data-event-id")));
/** What a row says: its line on the timeline, then its Explanation and its
 *  Figures in the pane, each once `ready` holds or the wait is out (a row's
 *  chain reads land after it is selected). */
async function readRow(pg, id, { ready = () => true, wait = 30000 } = {}) {
  if (!(await selectRow(pg, id))) return "";
  const row = (await rowById(pg, id).textContent()) ?? "";
  const tabs = {};
  for (const tab of ["explanation", "figures"]) {
    if (!(await openPaneTab(pg, tab))) continue;
    const body = paneBody(pg, tab, id);
    const until = Date.now() + wait;
    do {
      await pg.waitForTimeout(400);
      tabs[tab] = (await body.textContent().catch(() => "")) ?? "";
    } while (!ready(tabs[tab], tab) && Date.now() < until);
  }
  return `${row}\n${tabs.explanation ?? ""}\n${tabs.figures ?? ""}`;
}
/** Every row's words, or those of `ids`. */
async function readRows(pg, ids, opts) {
  const out = [];
  for (const id of ids ?? (await rowIds(pg))) out.push(await readRow(pg, id, opts));
  return out.join("\n");
}
/** The Flows tab with its explanation and every part of it open. */
async function readFlows(pg) {
  await openPaneTab(pg, "flows");
  await pg
    .locator(`${PANE} [aria-label="Show Lifetime flows explanation"]`)
    .first()
    .click({ timeout: 5000 })
    .catch(() => {});
  await pg.waitForSelector("[data-llamalend-flows-note]", { timeout: 30000 }).catch(() => {});
  for (const b of await pg.$$('[data-llamalend-flows-note] button[aria-expanded="false"]'))
    await b.click({ timeout: 1000 }).catch(() => {});
  await pg.waitForTimeout(400);
  return pg.$$eval('[data-event-pane] [data-prov-scope="flows"]', (els) => els.map((e) => e.textContent).join("\n"));
}
/** The overview and the notice, once the live read has answered. */
async function readOverview(pg) {
  await pg.waitForSelector("[data-first-view-headlines], [data-first-view-outcome]", {
    timeout: 120000,
  });
  await pg
    .waitForFunction(() => document.querySelector("[data-first-view-pending]") == null, null, { timeout: 60000 })
    .catch(() => {});
  return wholeText(pg);
}

let failures = 0;
const check = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
};

/** A check that compares the page against a WIRE value. If the wire never
 *  answered, the comparison was never MADE — reporting it as a failure invents
 *  a page bug out of a backend outage ("60 cards vs undefined on the wire"
 *  reads as a rendering fault and is not one). Skips loudly instead; the
 *  upstream failure is already its own FAIL, and one root cause should produce
 *  one red line. */
const checkVsWire = (name, wireValue, cond, detail = "") => {
  if (wireValue == null) {
    console.log(`SKIP  ${name} — the wire never answered, so nothing was compared`);
    return;
  }
  check(name, cond, detail);
};

/** The card's own compact rule, written out from the standard library rather
 *  than imported: `lib/utils/format.formatCompact` renders four digits and up
 *  in compact notation at two fraction digits, anything smaller plainly. Kept
 *  independent of the code under test so the expected string is derived, not
 *  borrowed from the renderer. */
// The house compact rule (lib/shared/format-compact.ts, one decimal and a K/M/B
// unit from a thousand up, two decimals below), restated.
const compact = (n) => {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  const one = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  for (const [size, suffix] of [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ]) {
    if (abs >= size) return `${sign}${one(Math.round((abs / size) * 10) / 10)}${suffix}`;
  }
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/**
 * Find a position that is soft-liquidating RIGHT NOW.
 *
 * Soft-liquidation is a live chain state — a price move puts a position into it
 * and another takes it out — and it lives in a state read, not in the indexed
 * history, so there is no such thing as a durable fixture for it. The subject
 * is found by paging the listing's own API, which layers the per-page
 * `user_state` overlay onto the open rows and is therefore the only place the
 * `inSoftLiq` flag exists at all.
 *
 * The subject is then confirmed against the PER-POSITION chain route, which is
 * a different code path reading the same contracts: the batched page overlay
 * and the single-position multicall must agree that this position has a loan,
 * is soft-liquidating, and has converted something. That agreement is the
 * positive control for everything asserted about it below, and the figures the
 * page is checked against come from the chain read, not from the listing lane
 * the page itself renders.
 */
async function findSoftLiq(want = "soft", pages = 12, perPage = 100) {
  for (let i = 0; i < pages; i++) {
    const res = await hostFetch(`${BASE}/api/llamalend/positions?status=open&limit=${perPage}&offset=${i * perPage}`);
    if (!res.ok) throw new Error(`listing API ${res.status} while discovering a soft-liq position`);
    const j = await res.json();
    const rows = j.data ?? [];
    if (rows.length === 0) break;
    for (const row of rows) {
      // "soft": in the bands and not liquidatable (the listing row's "In
      // soft-liquidation"); "liquidatable": health(user, true) below 0.
      if (want === "soft" ? !row.inSoftLiq || row.liquidatable !== false : !row.liquidatable) continue;
      const cRes = await hostFetch(
        `${BASE}/api/chain/llamalend/position?controller=${row.controller}&user=${row.user}`,
      );
      if (!cRes.ok) continue;
      const chain = await cRes.json();
      if (chain.chainStale) continue;
      const agrees =
        want === "soft"
          ? chain.inSoftLiq === true && chain.converted > 0 && chain.bands > 0 && chain.healthFull >= 0
          : chain.healthFull != null && chain.healthFull < 0;
      if (chain.hasLoan === true && agrees) {
        return { controller: row.controller, user: row.user, chain, scanned: i * perPage + rows.length };
      }
    }
  }
  return null;
}

// ── 0. RAW WIRE — exact values straight off the backend ─────────────────────
// Resolved from THIS FILE's location up to the repo root, not from the cwd.
// This path is why the move into scripts/verify/ has to be deliberate: it used
// to read `./.env.local` beside a script that lived at the repo root, and the
// move silently redirected it to scripts/verify/.env.local. Anchoring it to the
// script means the verifier also runs correctly from any working directory.
const env = readFileSync(new URL("../../.env.local", import.meta.url), "utf8");
// A value already set in the environment wins; the file is the fallback.
const RAILS =
  process.env.RAILS_API_URL ||
  env
    .match(/^RAILS_API_URL=(.*)$/m)[1]
    .trim()
    .replace(/^"|"$/g, "");
const TOKEN =
  process.env.API_BEARER_TOKEN ||
  env
    .match(/^API_BEARER_TOKEN=(.*)$/m)?.[1]
    ?.trim()
    .replace(/^"|"$/g, "");
const H = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
// ⚠️ A transport failure must NOT be readable as a data failure. This was a
// bare `.json()`, so an upstream 429 returned `{success:false,error:"Too many
// requests"}` and every downstream shape assertion then failed on it — the run
// reported "booleans are booleans: FAIL", "raw amounts are strings: FAIL" and
// three more, which describe a backend schema bug that does not exist, before
// throwing on the first `.map` of an undefined array. Rate limiting now says
// so in one line, in the one place that can tell the difference.
const api = async (p) => {
  const res = await fetch(`${RAILS}${p}`, { headers: H });
  if (!res.ok) throw new Error(`upstream ${res.status} ${res.statusText} for ${p}`);
  const j = await res.json();
  if (j && j.success === false) throw new Error(`upstream error for ${p}: ${j.error}`);
  return j;
};

// The whole wire section is one unit: if the backend is unreachable or rate
// limiting us, none of these assertions has been TESTED, and reporting them
// individually as failures is a lie about what was checked. One FAIL, named
// for what actually went wrong, and the browser section still runs.
try {
  const j = await api("/api/llamalend/positions?limit=1");
  const row = j.rows?.[0];
  check("wire: positions envelope is {rows,total,limit,offset}", Array.isArray(j.rows) && typeof j.total === "number");
  check(
    "wire: market.version is a NUMBER 1|2 (not 'V1'/'v1')",
    typeof row?.market?.version === "number" && [1, 2].includes(row.market.version),
    `${JSON.stringify(row?.market?.version)} (${typeof row?.market?.version})`,
  );
  check(
    "wire: status is lowercase enum",
    ["open", "closed", "liquidated"].includes(row?.status),
    JSON.stringify(row?.status),
  );
  check("wire: booleans are booleans", typeof row?.isOpen === "boolean" && typeof row?.everLiquidated === "boolean");
  check("wire: raw amounts are strings", typeof row?.debtRaw === "string");

  const liq = await api("/api/llamalend/positions?status=liquidated&limit=1");
  check(
    "wire: liquidated rows carry n1 null (stale ticks withheld)",
    liq.rows?.[0]?.n1 === null,
    JSON.stringify(liq.rows?.[0]?.n1),
  );
  const v2 = await api("/api/llamalend/positions?version=2&limit=5");
  // Was "version=2 is empty (pre-launch)". V2 has since launched, so the
  // assertion asserted history. What is durable is that the FILTER works:
  // whatever it returns is version 2 and nothing else.
  check(
    "wire: version filter returns only V2 rows",
    (v2.rows ?? []).every((r) => r.version === 2 || r.version == null),
    `total ${v2.total}`,
  );
  const surv = await api("/api/llamalend/positions?hasLiquidations=true&status=open&limit=1");
  check(
    "wire: open survivors exist (two-axis status is real)",
    surv.total > 0 && surv.rows?.[0]?.everLiquidated === true,
    `${surv.total} open ever-liquidated`,
  );

  const t = await api(`/api/llamalend/timeline?user=${LIQCASE.user}&controller=${LIQCASE.controller}&limit=200`);
  const legs = new Set(t.rows.map((x) => x.leg));
  const actions = new Set(t.rows.map((x) => x.action));
  check(
    "wire: timeline actions are the contract's exact strings",
    t.rows.length > 0 && [...actions].every((a) => ["borrow", "repay", "remove_collateral", "liquidation"].includes(a)),
    `${t.rows.length} rows: ${[...actions].join(",")}`,
  );
  check(
    "wire: legs are the contract's exact strings",
    t.rows.length > 0 && [...legs].every((l) => ["self", "borrower", "liquidator"].includes(l)),
    `${t.rows.length} rows: ${[...legs].join(",")}`,
  );
  // How many liquidation rows the chain left WITHOUT an after-image. The detail
  // grid must omit those stats entirely rather than print a zero — asserted
  // against this exact count on the page below.
  WIRE.liqRows = t.rows.filter((x) => x.action === "liquidation").length;
  WIRE.liqNoAfterImage = t.rows.filter(
    (x) => x.action === "liquidation" && x.collateral_after == null && x.debt_after == null,
  ).length;
  const selfRow = t.rows.find((x) => x.action === "liquidation" && x.leg === "self");
  const hardRow = t.rows.find((x) => x.action === "liquidation" && x.leg === "borrower");
  check("wire: a 'self' liquidation leg exists with self_liquidation=true", selfRow?.self_liquidation === true);
  check(
    "wire: a partial 'borrower' liquidation carries NULL after-image",
    hardRow != null && hardRow.debt_after === null && hardRow.collateral_after === null,
  );
  check(
    "wire: liquidation rows carry debt_repaid ≠ borrowed_amount (converted taken)",
    hardRow != null && hardRow.debt_repaid !== hardRow.borrowed_amount && BigInt(hardRow.borrowed_amount ?? "0") > 0n,
  );
  check(
    "wire: no same-tx phantom repay beside a liquidation (claim held)",
    !t.rows.some(
      (x) => x.action === "repay" && t.rows.some((l) => l.action === "liquidation" && l.tx_hash === x.tx_hash),
    ),
  );

  const mk = await api("/api/llamalend/markets");
  WIRE.marketCount = mk.markets.length;
  const snapped = mk.markets.filter((m) => m.snapshotBlock != null && m.totalDebtRaw != null);
  const unsnapped = mk.markets.filter((m) => m.snapshotBlock == null || m.totalDebtRaw == null);
  // The true invariant is not a count — it is that the un-snapshotted markets
  // are exactly the MOST RECENTLY ADDED ones, i.e. the sweep is merely behind
  // the newest arrivals. An OLD market losing its snapshot is a real fault and
  // still fails here, where "=== 59" would have gone green the moment the
  // count happened to match again.
  const newestSnapped = Math.max(0, ...snapped.map((m) => m.addedBlock ?? 0));
  check(
    "wire: every market has a snapshot, bar newly-added ones awaiting a sweep",
    unsnapped.every((m) => (m.addedBlock ?? 0) > newestSnapped),
    `${snapped.length}/${mk.markets.length} snapshotted${unsnapped.length ? `; awaiting sweep: ${unsnapped.map((m) => m.controller.slice(0, 10)).join(",")}` : ""}`,
  );
  check(
    "wire: global block present (post-first-sweep)",
    mk.global != null && typeof mk.global.market_count === "number",
    JSON.stringify(mk.global?.market_count),
  );
  // Surfaced explicitly rather than buried in a frozen count: the global
  // aggregate must agree with the market list it aggregates — but AS OF ITS
  // OWN BLOCK, which is the part a bare `=== markets.length` got wrong.
  //
  // `global` is stamped at a completed sweep (`global.block_number` equals the
  // `snapshotBlock` on every swept market), so a market created on chain AFTER
  // that block is legitimately absent from the count. That is the same lag the
  // snapshot check above tolerates, and asserting equality made an expected
  // few-hundred-block gap read as a data fault: on 2026-07-27 the list held 60
  // and the count said 59, purely because syrupUSDC/crvUSD was added at block
  // 25,603,281 against a sweep at 25,544,900.
  //
  // The real invariant survives: every market that EXISTED at the sweep block
  // must be counted, so an aggregate that drops an old market still fails.
  const countableAtSweep = mk.markets.filter((m) => (m.addedBlock ?? 0) <= (mk.global?.block_number ?? 0));
  const addedSinceSweep = mk.markets.length - countableAtSweep.length;
  check(
    "wire: global market_count accounts for every market that existed at its own block",
    mk.global?.market_count === countableAtSweep.length,
    `global ${mk.global?.market_count} vs ${countableAtSweep.length} listed at block ${mk.global?.block_number}` +
      (addedSinceSweep ? ` (+${addedSinceSweep} added since the sweep, not yet countable)` : ""),
  );
} catch (err) {
  check("wire: the indexed backend answered", false, err && err.message);
}

// ⚠️ Everything from here to the summary runs against a live dev server, and
// any single `waitForSelector` that times out throws. Unguarded, that killed
// the script mid-run: 33 checks had already been decided and NONE of them were
// reported, on a log indistinguishable from "this guard never ran". The throw
// is now itself a FAIL and the verdict always prints. Same fix as 084f221, one
// file it had not reached.
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
  await ungroupBesidePane(page);
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));

  // ── 1. /llamalend/markets — the protocol view (chain-direct, real figures) ──
  await page.goto(`${BASE}${EXPLORER}/markets`, { waitUntil: "networkidle", timeout: 180000 });
  const h1 = await page.textContent("h1");
  check("markets: heading renders", /^\s*Markets\s*$/.test(h1 ?? ""), h1 ?? "");
  let body = await page.textContent("body");
  // The roster (R1) groups the markets by era (R1.1): the first group opens on
  // arrival, so the rows on the page are the open groups' and each group's
  // heading states its count. The counts sum to the wire's roster.
  const groupCounts = await page.$$eval("[data-llamalend-group] [data-row-group-toggle]", (els) =>
    els.map((e) => Number(((e.textContent ?? "").match(/(\d+)\s+markets?/) ?? [])[1] ?? 0)),
  );
  const listed = groupCounts.reduce((a, b) => a + b, 0);
  checkVsWire(
    "markets: the era groups count every market on the wire",
    WIRE.marketCount,
    listed === WIRE.marketCount,
    `${groupCounts.join("+")} = ${listed} vs ${WIRE.marketCount} on the wire`,
  );
  // The census is asserted for SELF-CONSISTENCY against the wire, not against a
  // frozen split: the stated total must match the backend, and the three parts
  // must sum to it. The head's band: "Markets" then the count, the lineage
  // split in its notes.
  const vitals = await page.evaluate(() => document.body.innerText);
  const census = vitals.match(/Markets\s*(\d+)[\s\S]*?\b(\d+) V1 lend · (\d+) V1 mint · (\d+) V2/i);
  const [total, lend, mint, v2n] = (census ?? []).slice(1).map(Number);
  checkVsWire(
    "markets: census total matches the wire and its parts sum to it",
    WIRE.marketCount,
    census != null && total === WIRE.marketCount && lend + mint + v2n === total,
    census ? `${total} = ${lend}+${mint}+${v2n}, wire ${WIRE.marketCount}` : "census line not found",
  );
  check(
    "markets: the markets that lend another token are their own group",
    (await page.locator('[data-llamalend-group="not-crvusd"]').count()) === 1 && /Lending another token/.test(body),
  );
  // Each row opens its market's page (R2).
  const firstRow = await page.locator("[data-llamalend-market]").first().getAttribute("data-llamalend-market");
  check(
    "markets: each row opens its market's page",
    firstRow != null && (await page.locator(`a[href="/ethereum/llamalend/markets/${firstRow}"]`).count()) > 0,
    firstRow ?? "no row",
  );
  check("markets: no page errors", pageErrors.length === 0, pageErrors.join(" | "));

  // ── 2. /llamalend listing — REAL index rows through the proxy ───────────────
  pageErrors.length = 0;
  await page.goto(`${BASE}${EXPLORER}`, { waitUntil: "networkidle", timeout: 180000 });
  body = await page.textContent("body");
  // The lifecycle pill is a status dot since ui-jobs 856.
  const openDots = await page.locator('[data-card-status-dot="open"]').count();
  check("listing: Open cards render from the live index", openDots > 0, `${openDots} open dots`);
  check("listing: market pair identity on rows", /\/ crvUSD/.test(body));
  check("listing: no page errors", pageErrors.length === 0, pageErrors.join(" | "));

  // Closed with the "Closed by liquidation" switch (ui-jobs 805).
  await page.goto(`${BASE}${EXPLORER}?status=closed&ended=liquidated`, { waitUntil: "networkidle", timeout: 180000 });
  body = await page.textContent("body");
  // The closed-card outcome pill renders "Liquidated" (mixed case — asserted
  // against the actual render, not an assumed all-caps).
  const openOnClosed = await page.locator('[data-card-status-dot="open"]').count();
  check(
    "listing: Closed by liquidation renders Liquidated cards",
    /Liquidated/.test(body) && openOnClosed === 0,
    `${openOnClosed} open dots`,
  );

  // The soft-liq subject, found at run time — see findSoftLiq(). Everything
  // from here to the end of section 3 asserts against the chain read it
  // confirmed the subject with, so a run that found no soft-liquidating
  // position anywhere has not tested the overlay at all and says so.
  const SOFTLIQ = await findSoftLiq();
  if (!SOFTLIQ) {
    console.log(
      "\nNO EVIDENCE — no open position is soft-liquidating right now, so the converted-amount " +
        "overlay and the band axis were never exercised. This is not a pass.",
    );
    await browser.close();
    process.exit(1);
  }
  const sl = SOFTLIQ.chain;
  const converted = compact(sl.converted);
  console.log(
    `INFO  soft-liq subject discovered after ${SOFTLIQ.scanned} open rows: ` +
      `${SOFTLIQ.controller}/${SOFTLIQ.user} — ${sl.collateralSymbol}/${sl.borrowedSymbol}, ` +
      `${sl.converted} ${sl.borrowedSymbol} converted across ${sl.bands} bands`,
  );

  // The subject's row must say it is soft-liquidating (the O(page) user_state
  // overlay on an open row) and name the converted amount beside its collateral;
  // the detail section below checks it against the single-position multicall.
  await page.goto(`${BASE}${EXPLORER}?q=${SOFTLIQ.user}`, { waitUntil: "networkidle", timeout: 180000 });
  body = await page.textContent("body");
  check(
    `listing: soft-liq overlay lands on the searched row (${converted} converted)`,
    /In soft-liquidation/i.test(body) && !/Liquidatable/.test(body),
    /In soft-liquidation/i.test(body) ? "the row states it" : "no soft-liquidation state on the row",
  );
  const rowConverted = await page.locator("[data-llamalend-converted]").allTextContents();
  check(
    `listing: the row's collateral names the converted amount (${converted})`,
    rowConverted.some((t) => t.includes(converted) || /all converted from/.test(t)),
    rowConverted.join("; ") || "no converted amount on the row",
  );

  // ── 3. detail — index + chain, the full soft-liq surface ────────────────────
  pageErrors.length = 0;
  await page.goto(`${BASE}${EXPLORER}/${SOFTLIQ.controller}/${SOFTLIQ.user}`, {
    waitUntil: "networkidle",
    timeout: 180000,
  });
  // Gate on the overview's "Band state" figure: its label stands in every band
  // state.
  await page.waitForSelector('[data-first-view-figure="Band state"]', { timeout: 120000 });
  await readOverview(page);
  body = await page.textContent("body");
  check(
    `detail: overview renders (index + chain merged) — ${sl.collateralSymbol} / ${sl.borrowedSymbol}`,
    body.includes(`${sl.collateralSymbol} / ${sl.borrowedSymbol}`),
  );
  // The figure's receipt states the cross-check to the wei; the overview owes
  // the reader the figure and its soft-liquidation state.
  const bandState = await figureText(page, "Band state");
  const convertedNow = await figureText(page, "Converted");
  check(
    `detail: converted amount renders with its soft-liq state (${converted})`,
    convertedNow.includes(converted) && /Fully converted|Converting now/.test(bandState),
    `${convertedNow}; ${bandState}`,
  );
  // The count is the chain read's `bands`; the multiple is the Band state's tip.
  const bandsNow = await figureText(page, "Bands");
  check(
    `detail: the overview's bands (${sl.bands} bands + onset multiple)`,
    new RegExp(`^${sl.bands} bands?:`).test(bandsNow.trim()) && (await bandStateTip(page)),
    bandsNow,
  );
  {
    const said = await noticeOf(page);
    check(
      "detail: the notice says what the AMM's trades do to the position now",
      ("inside" in said || "below" in said) &&
        /is not returned/.test(said.inside ?? said.below) &&
        (await page.locator("[data-notice-caution]").count()) === 1,
      Object.keys(said).join(","),
    );
  }
  await firstPaneRow(page);
  body = await page.textContent("body");
  check(
    "detail: REAL timeline events render (borrow rows)",
    /Borrow/.test(body) && !/No transaction history/.test(body),
  );
  check("detail: no page errors", pageErrors.length === 0, pageErrors.join(" | "));

  // ── 3b. liquidatable — health(user, true) below 0 ──────────────────────────
  // Found at run time like the soft-liq subject. The listing row's pill says
  // "Liquidatable", never "In soft-liquidation"; the page's notice says it first
  // and the overview states the chain read's health.
  const LIQNOW = await findSoftLiq("liquidatable");
  if (!LIQNOW) {
    console.log("NO EVIDENCE  liquidatable: no open position reads health below 0 right now");
  } else {
    const h = LIQNOW.chain.healthFull * 100;
    const a = Math.abs(h);
    const healthText = `${h < 0 ? "−" : ""}${
      a > 0 && a < 0.01
        ? a.toLocaleString("en-US", { maximumSignificantDigits: 2 })
        : a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }%`;
    console.log(`INFO  liquidatable subject ${LIQNOW.controller}/${LIQNOW.user} at health ${healthText}`);
    await page.goto(`${BASE}${EXPLORER}?q=${LIQNOW.user}`, { waitUntil: "networkidle", timeout: 180000 });
    await page.waitForSelector("text=/Liquidatable/", { timeout: 60000 }).catch(() => {});
    body = await page.textContent("body");
    // The listing row's pill says Liquidatable (llamalend-position-card.tsx:
    // a listing row has no panel, so its pill says it); the row states no
    // health since the card of ui-jobs 324, so the health is the detail's.
    check(
      `listing: liquidatable row reads "Liquidatable"`,
      /Liquidatable/i.test(body) && !/In soft-liquidation/i.test(body),
    );
    pageErrors.length = 0;
    await page.goto(`${BASE}${EXPLORER}/${LIQNOW.controller}/${LIQNOW.user}`, {
      waitUntil: "networkidle",
      timeout: 180000,
    });
    await page.waitForSelector('[data-notice-line="liquidatable"]', { timeout: 120000 }).catch(() => {});
    const said = await noticeOf(page);
    const health = await figureText(page, "Health");
    check(
      `detail: the notice says anyone may liquidate it, in the caution tone, and Health reads ${healthText}`,
      /anyone may liquidate this loan now/.test(said.liquidatable ?? "") &&
        (await page.locator('[data-notice-caution] [data-notice-line="liquidatable"]').count()) === 1 &&
        health.includes(healthText),
      `${said.liquidatable ?? "no liquidatable line"}; Health ${health}`,
    );
    check(
      "detail: the notice leads with the liquidatable line",
      Object.keys(said)[0] === "liquidatable",
      Object.keys(said).join(","),
    );
    check("detail (liquidatable): no page errors", pageErrors.length === 0, pageErrors.join(" | "));
  }

  // ── 4. detail — hard liquidation (partial) + self-liquidation legs ──────────
  pageErrors.length = 0;
  await page.goto(`${BASE}${EXPLORER}/${LIQCASE.controller}/${LIQCASE.user}`, {
    waitUntil: "networkidle",
    timeout: 180000,
  });
  await firstPaneRow(page);
  body = await readOverview(page);
  check(
    "liq detail: the ended overview states an outcome (no false OPEN)",
    /^(Liquidated|Closed)$/.test(
      await page.$eval("[data-first-view-outcome] > :nth-child(2)", (e) => e.textContent.trim()).catch(() => ""),
    ),
  );
  check("liq detail: hard-liquidation row reads Liquidated", /Liquidated/.test(body));
  check("liq detail: SELF-liquidation renders as its own label", /Self-liquidation/.test(body));
  check("liq detail: no band figures on a closed position", (await figureText(page, "Bands")) === "");

  // A partial liquidation logs no after-state. The row states what the
  // position held from the chain read at its block (event-state), so every
  // liquidation row's Figures carry the collateral after.
  {
    const ids = await page.$$eval("[data-event-id]", (rows) =>
      rows
        .filter((r) => /Liquidated|Self-liquidation/.test(r.textContent ?? ""))
        .map((r) => r.getAttribute("data-event-id")),
    );
    const after = /After this event\s*Collateral total(, explain)?\s*[<$\d]/;
    const said = [];
    for (const id of ids) said.push(await readRow(page, id, { ready: (t, tab) => tab !== "figures" || after.test(t) }));
    check(
      "liq detail: every liquidation row states its collateral after (log or chain read)",
      said.length > 0 && said.every((t) => after.test(t)),
      `${said.filter((t) => after.test(t)).length} of ${said.length} rows (wire ${WIRE.liqRows}, ${WIRE.liqNoAfterImage} with no after-image)`,
    );
    check(
      "liq detail: converted-taken stated (both AMM legs seized)",
      said.some((t) => /converted/i.test(t)),
    );
  }
  check("liq detail: no page errors", pageErrors.length === 0, pageErrors.join(" | "));

  // ── 5. detail — add-collateral rendering (borrow with loan=0) ───────────────
  await page.goto(`${BASE}${EXPLORER}/${ADDCOLL.controller}/${ADDCOLL.user}`, {
    waitUntil: "networkidle",
    timeout: 180000,
  });
  // The row reads "Added collateral" alone, no "Borrowed" beside it (decision
  // 0045: the head is words).
  await page.waitForSelector("text=/^Added collateral$/", { timeout: 120000 });
  const addRow = await page.locator("text=/^Added collateral$/").first().locator("xpath=..").textContent();
  check(
    "add-collateral: the row reads Added collateral with no Borrowed (never a zero borrow)",
    !/Borrowed/.test(addRow ?? ""),
    addRow ?? "",
  );

  // ── 6. the newcomer-review fixture — reads at block − 1 and block ─────────
  // A closed block's state never changes, so these raw figures are exact
  // forever (rails-ops item 77, the LlamaLend loop; checked against the
  // answer key's chain reads).
  const NR = {
    controller: "0xaade9230aa9161880e13a38c83400d3d1995267b",
    user: "0x8f1e003313650b3629a0d73b26a227574bad6c2d",
  };
  const es = async (block) =>
    (
      await hostFetch(
        `${BASE}/api/chain/llamalend/event-state?controller=${NR.controller}&user=${NR.user}&block=${block}`,
      )
    ).json();
  const addColl = await es(25305369);
  check(
    "event-state: add-collateral row reads 1.0472 → 2.0480 WETH",
    addColl.before?.collateralRaw === "1047182052278762595" && addColl.after?.collateralRaw === "2048046494738597881",
    `${addColl.before?.collateralRaw} → ${addColl.after?.collateralRaw}`,
  );
  check(
    "event-state: bands 76…79 → 122…125, health 109.48% after",
    addColl.before?.n1 === "76" && addColl.after?.n1 === "122" && addColl.after?.healthRaw === "1094808657500230440",
    `${addColl.before?.n1} → ${addColl.after?.n1}, ${addColl.after?.healthRaw}`,
  );
  const repayIn = await es(25388879);
  check(
    "event-state: in-band repay holds 1,484.58 crvUSD converted, health 2.35% → 5.08%",
    repayIn.before?.convertedRaw === "1484575794186193099399" &&
      repayIn.before?.healthRaw === "23488142984460246" &&
      repayIn.after?.healthRaw === "50844625291548962",
  );
  // The position was liquidated on 29 Oct 2026, so the live read has no loan
  // and the overview is the ended one: how it ended, and the owner's outcome.
  const live = await (
    await hostFetch(`${BASE}/api/chain/llamalend/position?controller=${NR.controller}&user=${NR.user}`)
  ).json();
  check(
    "position: the liquidated loan reads no loan on the live read",
    live.hasLoan === false && live.healthFull == null,
    `hasLoan ${live.hasLoan}, healthFull ${live.healthFull}`,
  );
  await page.goto(`${BASE}${EXPLORER}/${NR.controller}/${NR.user}`, { waitUntil: "networkidle", timeout: 180000 });
  await firstPaneRow(page);
  body = await readOverview(page);
  check(
    "nr: the liquidated overview states the owner's outcome",
    /Outcome[\s\S]{0,40}Liquidated\s*29 Oct 2026/.test(body) &&
      /kept the 15,916\.479 crvUSD borrowed and not repaid; lost the 7\.6141 WETH deposited/.test(body),
  );
  {
    // The 13 Jun add-collateral row: its before is the chain's read at the
    // block before (health 2.63%, event-state above).
    const id = (await rowIds(page)).find((i) => i.includes(":187:"));
    const rose = /Health rose from 2\.63% to 109\.48%/;
    const t = id ? await readRow(page, id, { ready: (x, tab) => tab !== "explanation" || rose.test(x) }) : "";
    check(
      "nr: the add-collateral row reads its before from the chain",
      /Added 1\.001 WETH of collateral without changing the debt/.test(t) && rose.test(t),
      t.slice(0, 160),
    );
    check(
      "nr: the add-collateral row says the direction in price",
      /moved the bands 46 down in price, to 122…125/.test(t) && !/placed the bands/.test(t),
    );
  }
  check("nr: no 'reversibly' in the page copy", !/reversibl/i.test(body));

  // ── 7. round 2: a position in its bands now, and a closed-and-reopened one ─
  const INBAND = {
    controller: "0x4e59541306910ad6dc1dac0ac9dfb29bd9f15c67",
    user: "0xfd4b674df85d12f63efd4093dd0c30dd6de60645",
    open: "borrow:96ab9822058bad72ec9b1f7780b5fd38f33cbbc0dd1c5e2436c6469e1fe6fef1:785:self",
  };
  const inbandLive = await (
    await hostFetch(`${BASE}/api/chain/llamalend/position?controller=${INBAND.controller}&user=${INBAND.user}`)
  ).json();
  const p2 = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
  await ungroupBesidePane(p2);
  await p2.goto(`${BASE}${EXPLORER}/${INBAND.controller}/${INBAND.user}`, {
    waitUntil: "networkidle",
    timeout: 180000,
  });
  // The opening row's Figures name the price to its first band, a closed
  // block's read (exact forever); the overview's band top is today's, higher by
  // the interest multiplier since. (Since the 7 Oct 2026 liquidation and the
  // full conversion after it, the position is liquidatable, no longer in its
  // bands: its live lines read as such below.)
  await firstPaneRow(p2);
  await readOverview(p2);
  const firstBand = /Price to the first band(, explain)?\s*83,966\.3 crvUSD/;
  const openText = await readRow(p2, INBAND.open, { ready: (t, tab) => tab !== "figures" || firstBand.test(t) });
  const bandsText = await figureText(p2, "Bands");
  const flowsText = await readFlows(p2);
  const inSaid = await noticeOf(p2);
  const top = bandsText.match(/bands?:\s*([\d,.]+)(K?)/);
  const nowTop = top ? Number(top[1].replace(/,/g, "")) * (top[2] ? 1000 : 1) : NaN;
  check(
    "inband: opening row prices its first band at 83,966.3; the overview prices the bands higher now",
    firstBand.test(openText) && nowTop > 83966.3,
    `now ${top?.[0]}`,
  );
  check(
    "inband: the Flows explanation says band prices rise with interest",
    /Band prices rise with the market's interest/.test(flowsText),
  );
  check(
    "inband: the Converted figure states the balance and where it came from",
    /[\d.,]+K?[\s\S]*from sold WBTC/.test(await figureText(p2, "Converted")),
  );
  if (inbandLive.healthFull != null && inbandLive.healthFull >= 0 && inbandLive.healthFull < 0.05) {
    check("inband: health near 0 carries its plain line", /close to 0/.test(inSaid["near-zero"] ?? ""));
  } else {
    console.log(`SKIP  inband: near-0 health line — health is ${inbandLive.healthFull} now`);
  }
  if (inbandLive.fullyConverted) {
    check(
      "inband: a fully converted position says so",
      /Fully converted/.test(await figureText(p2, "Band state")) && "below" in inSaid,
    );
  } else {
    check("inband: net sold WBTC stated in the notice", /The AMM has sold [<\d.,]+ WBTC/.test(inSaid.sold ?? ""));
  }
  check(
    "inband: flows put the converted balance on the collateral bar",
    /from those sales is on the collateral bar: received, spent, withdrawn or seized/.test(flowsText),
  );
  check("inband: mint market line in the Flows explanation", /This is a mint market/.test(flowsText));
  check("inband: opening row reads Opened loan", /Opened loan/.test(openText));
  await p2.close();

  const REOPEN = {
    controller: "0x5756a035f276a8095a922931f224f4ed06149608",
    user: "0xa76532c17f4cdef7db3e554e0338a68b7952cb63",
    ids: [
      "borrow:989800b59b994e38dc7cefa9c267e41192bbcd491e84d836bee52a84601ba834:327:self",
      "borrow:9c9920a5d99941277b70ce26ce2fad21a0978988100e2f185f25fc3bcbf085d3:435:self",
      "repay:46fcdde48dbbe70804074e44c9315adad2dac503bbd3c2320ce194d0476aec0e:496:self",
      "borrow:11fbec31661912bd1ec5c2e151a97f501123493489335d43364950c64780435c:116:self",
    ],
  };
  const p3 = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
  await ungroupBesidePane(p3);
  await p3.goto(`${BASE}${EXPLORER}/${REOPEN.controller}/${REOPEN.user}`, {
    waitUntil: "networkidle",
    timeout: 180000,
  });
  await firstPaneRow(p3);
  await readOverview(p3);
  const [, openedAgain, closedFirst] = REOPEN.ids;
  body = await readRows(p3, REOPEN.ids, { ready: (t, tab) => tab !== "explanation" || t.trim() !== "", wait: 15000 });
  {
    const opens = [];
    for (const id of [REOPEN.ids[0], openedAgain, REOPEN.ids[3]])
      opens.push(/Opened loan/.test((await rowById(p3, id).textContent()) ?? ""));
    check("reopen: the first borrow of each loan opens it", opens.filter(Boolean).length === 2, opens.join(","));
  }
  check("reopen: no top-up wording on loan 2's first borrow", !/Borrowed another 9,000/.test(body));
  check("reopen: band move said in price", /moved the bands 2 up in price, to 74…83/.test(body));
  check(
    "reopen: the full repay reads Closed loan and clears the debt",
    /Closed loan/.test((await rowById(p3, closedFirst).textContent()) ?? "") &&
      /Repaid 18,701\.005 crvUSD of the position’s debt, clearing/.test(body),
  );
  check("reopen: lend market line in the Flows explanation", /This is a lend market/.test(await readFlows(p3)));
  await p3.close();

  const SPOT = {
    controller: "0xa920de414ea4ab66b97da1bfe9e6eca7d4219635",
    user: "0x1d737e0122c270c5fa476dab9038d05363ad3a3c",
  };
  await page.goto(`${BASE}${EXPLORER}/${SPOT.controller}/${SPOT.user}`, { waitUntil: "networkidle", timeout: 180000 });
  await firstPaneRow(page);
  body = `${await readOverview(page)}\n${await readRows(page, null, {
    ready: (t, tab) => tab !== "explanation" || /Health|before the bands/.test(t),
  })}`;
  check(
    "spot: 4 rows (two borrows, two liquidations)",
    (await rowIds(page)).length === 4,
    `${(await rowIds(page)).length}`,
  );
  check(
    "spot: liquidation row states the converted leg and the debt apart",
    /converted/.test(body) && /debt/.test(body),
  );
  check("spot N1: a positive health near 0 keeps its digits", /0\.0019%/.test(body) && !/Health\s*0\.00%/.test(body));
  check(
    "spot N1: liquidation 1 states why it was eligible",
    /Health was 0\.0019% at the end of the block before\. By this block’s time the oracle price had moved from [\d,.]+ to [\d,.]+ crvUSD, and health stood at −0\.0058% before the block’s transactions ran: below 0/.test(
      body,
    ),
  );
  check("spot N1: the grid states health at the start of the block", /−0\.0058% at the start of this block/.test(body));
  check(
    "spot N2: the owner's outcome in the overview and in the row",
    /For the owner: kept the 95,000 crvUSD borrowed; lost the 36\.4374 WETH deposited\./.test(body) &&
      /The owner receives nothing from a hard liquidation and keeps the crvUSD they borrowed\./.test(body) &&
      /the liquidator paid the other 39,794\.17\d? crvUSD and received the 16\.323\d? WETH/.test(body),
  );
  // N3: the row's Figures carry the collateral side as its own lines, the
  // WETH seized and the converted crvUSD apart.
  check(
    "spot N3: the WETH seized and the converted crvUSD are their own lines on the row",
    /Seized in liquidation(, explain)?[\s\S]{0,80}−16\.3232[\s\S]{0,80}Converted crvUSD(, explain)?[\s\S]{0,20}−56,527\.083/.test(
      body,
    ) && /lost the 36\.4374 WETH deposited/.test(body),
  );
  check(
    "spot N4: each liquidation figure is named",
    /16\.32 WETH taken, 56,527 crvUSD converted, 96,321 crvUSD cleared/.test(body),
  );
  check(
    "spot N5: the borrow row states the distance to the bands",
    /the price could fall 24% before the bands/.test(body),
  );
  check(
    "spot N6: the position's discount beside the market's",
    /liquidation discount on this position was 6%, copied from the market’s when the owner opened or added to the loan; the market’s is 9\.21% now/.test(
      body,
    ),
  );
  check(
    "spot N8: the remainder and the close are stated",
    /The remainder stayed open until 6 Dec 2025, when its health had fallen to −3\.41% and a second liquidation cleared it\./.test(
      body,
    ) && /The debt is cleared and the loan closed\./.test(body),
  );
  check("spot N11: the Flows explanation names a mint market", /This is a mint market/.test(await readFlows(page)));

  const CRVSPOT = "/0xeda215b7666936ded834f76f3fbc6f323295110a/0xcbce52b5576771c7c8f5c21e29640d29e9636a8f";
  await page.goto(`${BASE}${EXPLORER}${CRVSPOT}`, { waitUntil: "networkidle", timeout: 180000 });
  await page.waitForSelector('[data-first-view-figure="Health"]', { timeout: 120000 });
  await readOverview(page);
  check(
    "spot N7: a price under 1 keeps its digits",
    /bands?:\s*0\.\d{3,}/.test(await figureText(page, "Bands")),
    await figureText(page, "Bands"),
  );
  {
    const said = await noticeOf(page);
    check(
      "spot N9: an underwater position states what a liquidator would lose, and whose loss it is",
      /Taking all of it would cost [\d,.]+K? crvUSD and return [\d,.]+K? crvUSD[\s\S]*obliges no one to liquidate at a loss/.test(
        said.shortfall ?? "",
      ) && /bad debt/.test(said["bad-debt"] ?? ""),
      said.shortfall ?? "no shortfall line",
    );
  }
  check("spot N11: the Flows explanation names a lend market", /This is a lend market/.test(await readFlows(page)));

  // ── 8. round 4 ────────────────────────────────────────────────────────────
  const R4 = {
    controller: "0xa920de414ea4ab66b97da1bfe9e6eca7d4219635",
    user: "0x5668ead1edb8e2a4d724c8fb9cb5ffeabeb422dc",
  };
  {
    // P1: the 2 Jan borrow lowers health; the chain says which side is which.
    const es = await (
      await hostFetch(
        `${BASE}/api/chain/llamalend/event-state?controller=${R4.controller}&user=${R4.user}&block=18917707`,
      )
    ).json();
    const hb = Number(es.before?.healthRaw) / 1e18;
    const ha = Number(es.after?.healthRaw) / 1e18;
    check(
      "r4 P1 chain: the 2 Jan borrow takes health from 29.18% to 16.01%",
      hb > ha && hb.toFixed(4) === "0.2918" && ha.toFixed(4) === "0.1601",
      `${hb} → ${ha}`,
    );
    const p4 = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
    await ungroupBesidePane(p4);
    await p4.goto(`${BASE}${EXPLORER}/${R4.controller}/${R4.user}`, { waitUntil: "networkidle", timeout: 180000 });
    await firstPaneRow(p4);
    const p4Overview = await readOverview(p4);
    const fell = /Health fell from 29\.18% to 16\.01%\./;
    const p4Row = await readRow(
      p4,
      "borrow:c8302568cbf34ea126a3df7a52df0785d219ade32d19d5c8a7743211a378fce4:175:self",
      { ready: (t, tab) => tab !== "explanation" || fell.test(t), wait: 60000 },
    );
    check("r4 P1: the row says which way health went", fell.test(p4Row));
    check(
      "r4 P7: a closed, never-liquidated position's overview says it closed and its debt was repaid",
      /was closed on 10 Mar 2024, its debt repaid/.test(p4Overview),
    );
    check(
      "r4 P4: the Flows explanation names the AMM's sales on the collateral bar",
      ((t) =>
        /The AMM sells WETH as its price falls and buys it back as it rises/.test(t) &&
        /the collateral bar shows them as sold or bought back/.test(t))(await readFlows(p4)),
    );
    await p4.close();

    const p5 = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
    await p5.goto(
      `${BASE}${EXPLORER}/0xad444663c6c92b497225c6ce65fee2e7f78bfb86/0xe08d97e151473a848c3d9ca3f323cb720472d015`,
      { waitUntil: "networkidle", timeout: 180000 },
    );
    await readOverview(p5);
    {
      const said = await noticeOf(p5);
      check(
        "r4 P4: the shortfall line states the cost and the return, and that nobody is obliged to liquidate",
        /return [\d,.]+K? crvUSD/.test(said.shortfall ?? "") &&
          /The contract obliges no one to liquidate at a loss/.test(said.shortfall ?? ""),
        said.shortfall ?? "no shortfall line",
      );
    }
    await p5.close();

    // P5: the V2 market says so beside the pair.
    // The listing's first page holds no V2 row since its order changed, so
    // the row is a V2 sDOLA market's holder, searched.
    const v2 = (
      await (
        await hostFetch(`${BASE}/api/llamalend/positions?controller=0xc77d97cf01737eb7ace46cab7cd9f60ec51a40c0&limit=1`)
      ).json()
    ).data?.[0];
    const p6 = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
    await p6.goto(`${BASE}${EXPLORER}?q=${v2?.user ?? ""}`, { waitUntil: "networkidle", timeout: 180000 });
    await p6.waitForSelector("text=/V2 market/", { timeout: 120000 }).catch(() => {});
    const lbody = await wholeText(p6);
    check(
      "r4 P5: a V2 market says V2 market beside the pair",
      /V2 market/.test(lbody) && /sDOLA \/ crvUSD/.test(lbody) && !/crvUSDV2/.test(lbody),
      v2?.user ?? "no V2 holder",
    );
    await p6.goto(`${BASE}${EXPLORER}`, { waitUntil: "networkidle", timeout: 180000 });
    await p6.waitForSelector("text=/(mint|lend) market/", { timeout: 120000 }).catch(() => {});
    {
      const list = await wholeText(p6);
      check("r4 P5: mint and lend markets keep their kind", /mint market/.test(list) && /lend market/.test(list));
    }
    await p6.close();

    // P6: an open position above its bands: the overview states the fall left,
    // and the Flows explanation what lowers its health.
    const list = await (await hostFetch(`${BASE}/api/llamalend/positions?status=open&limit=25`)).json();
    let cushion = null;
    for (const r of list.data ?? []) {
      if (r.inSoftLiq) continue;
      const c = await (
        await hostFetch(`${BASE}/api/chain/llamalend/position?controller=${r.controller}&user=${r.user}`)
      ).json();
      if (c.hasLoan && c.healthFull != null && c.healthFull > 0 && c.health >= 1) {
        cushion = r;
        break;
      }
    }
    if (cushion) {
      const p7 = await browser.newPage({ extraHTTPHeaders: bypassHeaders() });
      await p7.goto(`${BASE}${EXPLORER}/${cushion.controller}/${cushion.user}`, {
        waitUntil: "networkidle",
        timeout: 180000,
      });
      body = await readOverview(p7);
      check(
        "r4 P6: the overview states the fall left before the bands",
        /would have to fall \d+% for the AMM to start converting/.test(body),
      );
      check(
        "r4 P6: the Flows explanation says what lowers health",
        /Health falls as the price moves down through the bands/.test(await readFlows(p7)),
      );
      await p7.close();
    } else {
      console.log("SKIP  r4 P6 — no open position above its bands among the first 25");
    }
  }

  // A market's page (R2): the r4 P8 market, wstETH 0x1e01…4d71, states its
  // terms as the chain returns them, its utilisation basis in the tip, and its
  // yield-share line where the collateral is one.
  const P8 = "0x1e0165dbd2019441ab7927c018701f3138114d71";
  await page.goto(`${BASE}${EXPLORER}/markets/${P8}`, { waitUntil: "networkidle", timeout: 180000 });
  await page.waitForSelector("[data-llamalend-market-page]", { timeout: 120000 });
  body = await page.textContent("body");
  check(
    "market page: the band terms in LlamaLend's words",
    /Loan discount/.test(body) && /Liquidation discount/.test(body) && /\bA\b/.test(body),
  );
  check("market page: no contract names on the surface", !/OneWayLendingFactory|monetary_policy|total_debt/.test(body));
  {
    const m = await (await hostFetch(`${BASE}/api/chain/llamalend/markets`)).json();
    const w = (m.markets ?? []).find((x) => x.controller === P8);
    const shown = await page.locator('[data-vital="borrow-rate"]').first().textContent();
    check(
      "r4 P8: wstETH 0x1e01…4d71 reads a 50% loan discount and a live borrow rate, as the chain returns them",
      w != null &&
        w.loanDiscount === 0.5 &&
        Number.isFinite(w.borrowAprPct) &&
        w.borrowAprPct > 0 &&
        /50\.0%/.test(body),
      w ? `${w.loanDiscount} ${w.borrowAprPct}; band shows ${shown}` : "",
    );
    // A market whose policy bounds hold the rate near zero (3 wei a second)
    // states them as its curve's terms.
    const nearZero = (m.markets ?? []).find((x) => x.minRateRaw === "3" && x.maxRateRaw === "3");
    if (nearZero) {
      await page.goto(`${BASE}${EXPLORER}/markets/${nearZero.controller}`, {
        waitUntil: "networkidle",
        timeout: 180000,
      });
      await page.waitForSelector("[data-llamalend-market-page]", { timeout: 120000 });
      const t = await page.textContent("[data-prov-scope='market-curve']");
      check(
        "market page: near-zero-rate markets state their policy bounds",
        /Maximum rate/.test(t ?? ""),
        t?.slice(0, 120),
      );
    }
    const sdola = (m.markets ?? []).find((x) => x.collateralSymbol === "sDOLA");
    if (sdola) {
      await page.goto(`${BASE}${EXPLORER}/markets/${sdola.controller}`, { waitUntil: "networkidle", timeout: 180000 });
      await page.waitForSelector("[data-llamalend-market-page]", { timeout: 120000 });
      body = await page.textContent("body");
      check(
        "market page: yield-bearing shares say why they price above 1",
        /sDOLA is a yield-bearing share of DOLA/.test(body),
      );
    }
  }

  // The screenshot is a debugging aid, not an assertion. It used to hard-code an
  // absolute path into one long-dead session's scratchpad directory, which throws
  // ENOENT anywhere else — a guard must not die decorating its own output. Opt in
  // with SHOT=/some/path.png.
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
} catch (err) {
  check("browser: the run reached the end of its route list", false, err && err.message);
} finally {
  await browser.close();
}

console.log(failures === 0 ? "\nALL CHECKS GREEN" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
