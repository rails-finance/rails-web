// Live wire + browser verification of the f(x) explorer against a dev server
// pointed at the real backend, with the chain reads the page makes.
//   BASE=http://localhost:3903 node scripts/verify/verify-fx-frontend.mjs
//
// Page views: 11. The six positions, the listing, the pools roster and the info
// page once each, and a pool's old link, which loads the roster and then the
// pool's page. Script reads (hostFetch): 30.
//
// Fixtures are positions whose history is fixed (every block below is years
// old); the head figures they check are read at run time, never pinned.
//   wsteth-249 — six rebalance hits on 3 Feb 2025, one of them (block
//                21,763,643) in a block where two transactions share log
//                indexes; per-hit figures read back from chain on 2026-09-29.
//   wsteth-137 — closed 18 Jan 2025, funded again 20 Jan, liquidated 3 Feb.
//   wbtc-484   — a 279,215.683 fxUSD debt cut by seven pool-wide rebalances;
//                a borrow on 6 Feb 2026 filled from a limit order the holder
//                signed (tx 0x901105d7…, sent by 0xaf13…dc06).
//
// A position page states its headline figures and note in the overview, and an
// event's words and sheet in the pane beside the timeline, so `readPosition`
// selects each row and reads both.
//   wsteth-154 — its last 287.88 fxUSD written off by a pool-wide Liquidate on
//                19 Mar 2025 (block 22,081,083; mig 369 on the server).
//   wsteth-177 — redemptions in March 2025 took 17,745.93 fxUSD of its debt.
//   wsteth-243 — liquidated three times on 3 Feb 2025, the last a call that
//                took nothing (block 21,763,933); funded again after it.

import { chromium } from "./lib/browser.mjs";
import { drawWholeList } from "../lib/timeline-draw.mjs";
import { hostFetch } from "./lib/host.mjs";
import { openTimelineDisplay } from "./lib/timeline-display.mjs";
import {
  figuresText,
  firstPaneRow,
  openPaneTab,
  openStanding,
  paneBody,
  selectRow,
  settledDate,
  STANDING,
  ungroupBesidePane,
} from "./lib/event-pane.mjs";

const BASE = process.env.BASE ?? "http://localhost:3903";
let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
let notChecked = 0;
/** A check read off the rows' words. Where it fails and rows were left unread
 *  (OPEN_MAX), what it wants may be on one of them: NOT CHECKED, not a pass. */
const checkRows = (p, name, ok, detail = "") => {
  if (ok || !p.unread?.length) return check(name, ok, detail);
  notChecked++;
  console.log(
    `NOT CHECKED  ${name} — ${p.unread.length} row(s) left unread could hold it${detail ? `; ${detail}` : ""}`,
  );
};
/** A check that a word is on no row. Over a part of the rows a pass proves
 *  nothing about the rest: NOT CHECKED where rows were left unread, unless it
 *  failed, which a row read already shows. */
const checkAbsent = (p, name, ok, detail = "") => {
  if (!ok || !p.unread?.length) return check(name, ok, detail);
  notChecked++;
  console.log(
    `NOT CHECKED  ${name} — none of the rows read has it; ${p.unread.length} row(s) left unread${detail ? `; ${detail}` : ""}`,
  );
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(path) {
  for (let i = 0; i < 4; i++) {
    const r = await hostFetch(BASE + path);
    if (r.ok) return r.json();
    await wait(2500 * (i + 1));
  }
  throw new Error(`${path} did not answer`);
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const W = (s) => Number(s) / 1e18;

// ── X2(a): six rebalance rows on wsteth-249, the 21,763,643 hit included ────
const tl249 = await json("/api/fx/position/wsteth/249/timeline");
const reb249 = tl249.events.filter((e) => e.context.data.eventType === "tickRebalance");
check(
  "wsteth-249 carries six rebalance rows",
  reb249.length === 6,
  `${reb249.length} rows at ${reb249.map((e) => e.blockNumber).join(", ")}`,
);
check(
  "the hit at block 21,763,643 (tick 5135) is on the timeline",
  reb249.some((e) => e.blockNumber === 21763643 && e.context.data.rebalancedTick === 5135),
);

// ── X3 / X8: per-hit figures against the chain reads of 2026-09-29 ──────────
// block: [coll before, coll after, debt before, debt after, ratio before, ratio after]
const KEY = {
  21763346: [1.747836, 1.304819, 3955.557, 2873.818, 0.904, 0.88],
  21763553: [1.304819, 1.285516, 2875.835, 2828.744, null, null],
  21763643: [1.285516, 1.169791, 2828.759, 2549.175, null, 0.88],
  21763673: [1.169791, 1.105043, 2549.175, 2393.729, null, 0.879],
  21763679: [1.105043, 1.077919, 2393.729, 2328.764, null, 0.877],
  21763753: [1.077919, 1.042631, 2328.764, 2244.544, null, 0.879],
};
let sumDebt = 0;
const st249 = await json(`/api/chain/fx/event-state?pool=wsteth&id=249&blocks=${Object.keys(KEY).join(",")}`);
for (const [block, k] of Object.entries(KEY)) {
  const b = st249.reads[String(Number(block) - 1)];
  const a = st249.reads[block];
  const ok =
    near(W(b.colls), k[0], 0.00001) &&
    near(W(a.colls), k[1], 0.00001) &&
    near(W(b.debts), k[2], 0.01) &&
    near(W(a.debts), k[3], 0.01) &&
    (k[4] == null || near(W(b.ratio), k[4], 0.001)) &&
    (k[5] == null || near(W(a.ratio), k[5], 0.001));
  sumDebt += W(b.debts) - W(a.debts);
  check(
    `rebalance at ${block}: before → after matches the chain read`,
    ok,
    `${W(b.colls).toFixed(6)} → ${W(a.colls).toFixed(6)} stETH, ${W(b.debts).toFixed(3)} → ${W(a.debts).toFixed(3)} fxUSD, ratio ${(W(b.ratio) * 100).toFixed(1)}% → ${(W(a.ratio) * 100).toFixed(1)}%`,
  );
}
check("the six hits cleared 1,713.04 fxUSD", near(sumDebt, 1713.044, 0.01), sumDebt.toFixed(3));

// ── X2(b): wbtc-484's pool-wide rebalances add up to its whole debt gap ────
const tl484 = await json("/api/fx/position/wbtc/484/timeline");
const reb484 = tl484.events.filter((e) => e.context.data.eventType === "tickRebalance");
check(
  "wbtc-484 carries its pool-wide rebalance rows",
  reb484.length === 7 && reb484.every((e) => e.context.data.poolWide === true),
  `${reb484.length} rows`,
);
check(
  "WBTC rebalance collateral is in 8-decimal WBTC",
  reb484.every((e) => Number(e.context.data.tickRebColls) > 0.01 && Number(e.context.data.tickRebColls) < 100),
  reb484.map((e) => e.context.data.tickRebColls).join(", "),
);
const blocks484 = [...new Set(reb484.map((e) => e.blockNumber))];
const st484 = await json(`/api/chain/fx/event-state?pool=wbtc&id=484&blocks=${blocks484.join(",")}`);
const cut484 = blocks484.reduce((s, b) => s + W(st484.reads[String(b - 1)].debts) - W(st484.reads[String(b)].debts), 0);
check("the pool-wide hits cleared 279,215.683 fxUSD", near(cut484, 279215.683, 0.01), cut484.toFixed(3));

// ── X1: wsteth-137's liquidation, in wstETH, adds up ────────────────────────
const tl137 = await json("/api/fx/position/wsteth/137/timeline");
const liq = tl137.events.find((e) => e.context.data.eventType === "liquidation");
const flow = liq.flows.find((f) => f.direction === "out");
check("the liquidation flow names wstETH", flow?.tokenSymbol === "wstETH", flow?.tokenSymbol);
const st137 = await json(`/api/chain/fx/event-state?pool=wsteth&id=137&blocks=${liq.blockNumber}`);
const rate = W(st137.reads[String(liq.blockNumber)].rate);
const lost = W(st137.reads[String(liq.blockNumber - 1)].colls) - W(st137.reads[String(liq.blockNumber)].colls);
const sent = Number(liq.context.data.liqColls) * rate;
const kept = lost - sent;
// The keeper's bounty is at most 4% of what it took; the protocol keeps 10% of it.
check(
  "0.1268 wstETH to the liquidator plus the protocol's share is the 0.1518 stETH the position lost",
  near(lost, 0.151773, 0.000001) && near(sent, 0.15119, 0.00001) && kept > 0 && kept <= lost * 0.04 * 0.1 * 1.01,
  `lost ${lost.toFixed(6)}, to the liquidator ${sent.toFixed(6)} stETH, kept ${kept.toFixed(6)} stETH, expense ${st137.expenseRatio}`,
);
const loans = tl137.events.filter((e) => e.context.data.reopens);
check("the 20 Jan 2025 deposit opens loan 2", loans.length === 1 && loans[0].context.data.loanNumber === 2);

// ── the pool's terms (X4 lines, X11 gate) ───────────────────────────────────
const terms = await json("/api/chain/fx/terms?pool=wsteth");

// ── browser ─────────────────────────────────────────────────────────────────
const browser = await chromium.launch();
/** Open `path`; `before` runs on the page first. */
const newPage = async (path, before) => {
  const pg = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await before?.(pg);
  const errors = [];
  pg.on("pageerror", (e) => errors.push(String(e)));
  await pg.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 180000 });
  return { pg, errors };
};
/** The page's words, tips included, without the scripts: the data payload
 *  names fields ("socializedDebt") that no reader sees. */
const wholeText = (pg) =>
  pg.evaluate(() => {
    const body = document.body.cloneNode(true);
    for (const s of body.querySelectorAll("script, style")) s.remove();
    return body.textContent;
  });
const oneLine = (t) => (t ?? "").replace(/\s+/g, " ").trim();

/** The most cards one page view opens (rails-ops verifier-suite: a page view
 *  asks for 30 /api requests at most). */
const OPEN_MAX = 5;

/** A page with no pane: up to OPEN_MAX buttons that open something pressed,
 *  then read. `look` reads the page before the presses, as `looked`. */
async function readPage(path, look) {
  const { pg, errors } = await newPage(path);
  await pg.waitForTimeout(9000);
  const looked = await look?.(pg);
  // Each card opened reads its own state at its block
  // (/api/chain/fx/event-state), so a page opens at most OPEN_MAX of them,
  // the newest first, and says how many it left shut.
  const shut = await pg.$$('button[aria-expanded="false"]');
  for (const b of shut.slice(0, OPEN_MAX)) await b.click({ timeout: 800 }).catch(() => {});
  if (shut.length > OPEN_MAX)
    console.log(`  · ${path}: opened ${OPEN_MAX} of ${shut.length} shut controls; ${shut.length - OPEN_MAX} left shut`);
  await pg.waitForTimeout(4000);
  const text = `${await pg.evaluate(() => document.body.innerText)}\n${await wholeText(pg)}`;
  await pg.close();
  return { text, errors, looked };
}

/** Each group's row with the list grouped, as a reader sees it: the name
 *  beside the drawing and the figures on it. The row's older header is in the
 *  page at opacity 0 (`.spine-head-pad`), so it is left out. */
const groupRows = (pg) =>
  pg.evaluate(() =>
    [...document.querySelectorAll("[data-pane-card]")]
      .filter((el) => !el.closest("[data-event-id]"))
      .map((el) => ({
        name: el.querySelector("[data-pane-title]")?.innerText.trim() ?? "",
        figures: (el.querySelector(".spine-cell")?.innerText ?? "").split("\n").map((t) => t.trim()),
      })),
  );
/** Turn "Group like events" off on the page as it stands, so its events are
 *  rows without a second load. */
async function ungroupHere(pg) {
  const display = await openTimelineDisplay(pg);
  if (!display) return false;
  const item = display.item("Group like events");
  if (await display.isOn(item)) await item.click({ timeout: 5000 });
  const off = !(await display.isOn(item));
  // By its button: with the position today open in full, Escape goes to that.
  await pg.locator("[data-filter-sheet-open]").first().click({ timeout: 5000 });
  await pg.locator("[data-filter-sheet]").waitFor({ state: "detached", timeout: 5000 });
  return off;
}

/** A position's page. `groups` is each group's row, read where asked for;
 *  `overview` the text over the timeline, less the position today in full;
 *  `rows` each selected event's explanation and figures; `flows` the pane's
 *  Chart, where the flows stand, with the position today in full. `wanted`
 *  picks the event ids to select, all of them unless given. A row the page
 *  never selected, or whose explanation stayed empty, is in `missed`. */
/** Read a position page in one view: its overview, its chart, and up to
 *  OPEN_MAX of its rows in the pane, those whose head matches `first` before
 *  the rest. Each row selected reads its own state at its block, so the rows
 *  left are named.
 *  `first`: a pattern, or patterns in order, for the row heads to select
 *  before the rest; `max`: the rows selected (OPEN_MAX unless a check needs
 *  more); `grouped`: open the list grouped and read its groups' rows first. */
async function readPosition(path, { wanted = () => true, first = null, max = OPEN_MAX, grouped = false } = {}) {
  const { pg, errors } = await newPage(path, grouped ? undefined : ungroupBesidePane);
  await firstPaneRow(pg);
  await pg.waitForTimeout(6000);
  const groups = grouped ? await groupRows(pg) : [];
  const overview = oneLine(
    await pg.evaluate(() => {
      const page = document.querySelector("[data-position-page]");
      const end = page?.querySelector("[data-event-pane], [data-event-id]");
      if (!page || !end) return "";
      const range = document.createRange();
      range.setStart(page, 0);
      range.setEndBefore(end);
      const over = range.cloneContents();
      over.querySelectorAll('[data-pane-slot="standing"]').forEach((el) => el.remove());
      return over.textContent;
    }),
  );
  await openPaneTab(pg, "chart");
  await openStanding(pg);
  // The chart's words with its bars' names, which are their labels.
  const flows = oneLine(
    await pg.evaluate((STANDING) => {
      const chart = document.querySelector('[data-event-pane] [data-pane-slot="chart"]');
      const labels = [...(chart?.querySelectorAll('[role="img"]') ?? [])].map((el) => el.getAttribute("aria-label"));
      return [chart?.textContent, ...labels, document.querySelector(STANDING)?.textContent].join(" ");
    }, STANDING),
  );
  // Beside a pane a shut run is one row, so the list is ungrouped for its events' rows.
  if (grouped) {
    check(`${path}: the list ungroups in place`, await ungroupHere(pg));
    await pg.waitForTimeout(1000);
  }
  // Beside a pane a long list draws only the rows near the window: the rows to
  // choose from are read off the whole list.
  const whole = await drawWholeList(pg);
  check(
    `${path}: the list is drawn whole before its rows are read`,
    whole.complete,
    `${whole.drawn} of ${whole.loaded}`,
  );
  const ids = await pg.evaluate(() => [
    ...new Set([...document.querySelectorAll("[data-event-id]")].map((el) => el.getAttribute("data-event-id"))),
  ]);
  const rows = {};
  const missed = [];
  const heads = await pg.evaluate(
    (list) =>
      Object.fromEntries(
        list.map((id) => [
          id,
          document.querySelector(`[data-event-id="${CSS.escape(id)}"] [data-pane-title]`)?.textContent ?? "",
        ]),
      ),
    ids,
  );
  const candidates = ids.filter(wanted);
  const ordered = [];
  for (const re of [first ?? []].flat())
    ordered.push(...candidates.filter((id) => !ordered.includes(id) && re.test(heads[id])));
  ordered.push(...candidates.filter((id) => !ordered.includes(id)));
  const chosen = ordered.slice(0, max);
  const unread = ordered.slice(max);
  if (ordered.length > chosen.length)
    console.log(
      `  · ${path}: selected ${chosen.length} of ${ordered.length} rows; ${ordered.length - chosen.length} left unread`,
    );
  for (const id of chosen) {
    if (!(await selectRow(pg, id))) {
      missed.push(id);
      continue;
    }
    // A press on a tab while the list still scrolls can move the place.
    await settledDate(pg);
    const said = { head: oneLine(await pg.locator(`[data-event-id="${id}"]`).first().textContent()) };
    for (const tab of ["explanation", "figures"]) {
      const read = () =>
        tab === "figures" ? figuresText(pg, id) : paneBody(pg, tab, id).textContent({ timeout: 1000 });
      if (await openPaneTab(pg, tab)) {
        // The body's chain reads land after the tab: read once it stops changing.
        let last = "";
        for (let i = 0; i < 20; i++) {
          const now = oneLine(await read().catch(() => ""));
          if (now && now === last) break;
          last = now;
          await pg.waitForTimeout(400);
        }
        said[tab] = last;
      }
    }
    if (!said.explanation) missed.push(id);
    rows[id] = said;
  }
  await pg.close();
  const said = Object.values(rows);
  return {
    errors,
    groups,
    overview,
    flows,
    rows,
    missed,
    unread,
    text: said.map((r) => `${r.head}\n${r.explanation ?? ""}\n${r.figures ?? ""}`).join("\n"),
  };
}
const sound = (name, p) => {
  check(`${name}: no page errors`, p.errors.length === 0, p.errors.slice(0, 2).join(" | "));
  check(
    `${name}: every row selected has its words in the pane`,
    Object.keys(p.rows).length > 0 && p.missed.length === 0,
    `${Object.keys(p.rows).length} rows, missed ${p.missed.join(", ") || "none"}`,
  );
};
/** The overview's two falls are the line each names over the LTV at the min
 *  price, which its tip states. */
const fallsAgree = (overview, t) => {
  const ltv = Number(/min price, where the LTV is ([\d.]+)%/.exec(overview)?.[1]) / 100;
  const m = /have to fall ([\d.]+)% for a keeper to be able to rebalance it, and ([\d.]+)% to liquidate it/.exec(
    overview,
  );
  const want = [1 - ltv / t.rebalanceRatio, 1 - ltv / t.liquidateRatio].map((x) => x * 100);
  return {
    ok: m != null && near(Number(m[1]), want[0], 0.2) && near(Number(m[2]), want[1], 0.2),
    detail: `${m?.[1]}% and ${m?.[2]}%, from the lines ${want.map((x) => x.toFixed(1)).join("% and ")}%`,
  };
};

// 249's checks read its six rebalances and two deposits (the open and a 2026
// one): eight rows, its own cap. On 29 Dec 2026 its two views, which are one
// now, read 5 and 13 /api: inside the 30.
const p249 = await readPosition("/ethereum/fx/wsteth-249", {
  first: [/Rebalanc/, /Deposit/, /Borrow|Repa/],
  max: 8,
  grouped: true,
});
sound("249", p249);
const named = (p) => p.groups.map((g) => [g.name, ...g.figures].join(" | ")).join("; ") || "no group's row";
check(
  "249: the run row says what it holds",
  p249.groups.some((g) => g.name === "6 rebalances"),
  named(p249),
);
// Each member's Explanation states this position's own change.
const own249 =
  p249.text.match(/This position: its debt fell by [\d,.]+ fxUSD to [\d,.]+, and its collateral by/g) ?? [];
checkRows(
  p249,
  "249: rebalance rows state this position's change",
  new Set(own249).size === 6,
  `${new Set(own249).size}`,
);
checkRows(
  p249,
  "249: the first hit's prose states a fall to 2,873.818 fxUSD and 90.4% → 88.0%",
  /debt fell by 1,081\.7\d* fxUSD to 2,873\.818[\s\S]{0,120}90\.4% to 88\.0%/.test(p249.text),
);
{
  const falls = fallsAgree(p249.overview, terms);
  check("249: the falls to the pool's two lines follow from its LTV at the min price", falls.ok, falls.detail);
}
check(
  "249: the note states what the pool cleared and the bad debt it added",
  /cleared 1\.7K fxUSD of its debt and added 5\.7\d* fxUSD of other positions' bad debt/.test(p249.overview),
);
checkAbsent(
  p249,
  "249: 'socialized' is on neither the overview nor a row",
  !/socializ/i.test(p249.overview + p249.text),
);
checkRows(
  p249,
  "249: the open row states the wstETH→stETH rate (1.467 × 1.192 = 1.748)",
  /1\.467 wstETH deposited is 1\.748 stETH at this block’s rate of 1\.1920/.test(p249.text),
);
checkRows(
  p249,
  "249: a 2026 deposit states the router's 0.3% fee",
  /0\.3% of the deposit \(0\.001 wstETH\)/.test(p249.text),
);

// ── round 2: one price on the card, the position's own figures first ────────
const p484 = await readPosition("/ethereum/fx/wbtc-484", { grouped: true });
sound("484", p484);
const wbtc = await json("/api/chain/fx/terms?pool=wbtc");
{
  // The headline's dollars, over the anchor price of the settled block.
  const { settled } = tl484.position;
  const px = (await json(`/api/chain/fx/event-state?pool=wbtc&id=484&blocks=${settled.block}&prices=1`)).reads[
    String(settled.block)
  ];
  const usd = Number(/ WBTC ?\$([\d,]+(?:\.\d+)?) ?Debt/.exec(p484.overview)?.[1].replace(/,/g, ""));
  check(
    "484: the collateral's USD is at the settled block's anchor price",
    near(usd / W(px.anchorPrice), settled.colls, settled.colls * 0.001),
    `$${usd} ÷ ${W(px.anchorPrice)} vs ${settled.colls} WBTC`,
  );
  const falls = fallsAgree(p484.overview, wbtc);
  check("484: the falls to the pool's two lines follow from its LTV at the min price", falls.ok, falls.detail);
}
check(
  "484: the note states the collateral and debt the pool took",
  /the pool took 3\.[5-9]\d* WBTC of its collateral,? (and )?cleared 279(\.\d)?K fxUSD of its debt/.test(p484.overview),
);
check(
  "484: yearly funding in the note while the pool charges it",
  /Funding takes collateral at [\d.]+% a year now/.test(p484.overview) === wbtc.fundingRatio > 0,
  `fundingRatio ${wbtc.fundingRatio}`,
);
check(
  "484: the run row states this position's total",
  p484.groups.some(
    (g) => g.name === "7 rebalances" && g.figures.includes("279K") && g.figures.some((t) => /^3\.54\d*$/.test(t)),
  ),
  named(p484),
);
checkRows(
  p484,
  "484: the 6 Feb borrow names the limit order and who held the NFT",
  /0xaf13…dc06 sent this transaction to fill a limit order the holder at the time \(0x860e…e5c5\) had signed/.test(
    p484.text,
  ),
);
checkRows(
  p484,
  "484: a router row names its schedule and the default",
  /the f\(x\) router \(0x3363…c708\)[^.]*, on the schedule the pool sets for that caller \(0\.3% of a deposit[^)]*\): 0\.3% of the deposit/.test(
    p484.text,
  ) &&
    /The pool’s default at this block charges 0\.\d% of a borrow, 0\.2% of a repayment and nothing on a deposit or a withdrawal/.test(
      p484.text,
    ),
);
checkRows(
  p484,
  "484: the owner's own repay is on the default schedule",
  /the holder at the time \(0x860e…e5c5\), who sent the transaction, on the pool's default schedule \([^)]*\): 0\.2% of the repayment/.test(
    p484.text,
  ),
);
checkRows(
  p484,
  "484: a rebalance row states the min-price judgement",
  // The WBTC pool's priceOracle() (0xb3c9…6390) getPrice() min leg at block
  // 23,847,368, the block before the rebalance row at 23,847,369: 79,675.432654471277107225.
  /The pool judged the tick at the oracle’s min price, \$79,675\.432654 at the block before/.test(p484.text),
);

// ── Y10: the pool-wide Liquidate names twelve positions ─────────────────────
{
  const named = [154, 308, 302, 215, 116, 294, 159, 143, 174, 169, 209, 136];
  const got = [];
  for (const id of named) {
    const tl = await json(`/api/fx/position/wsteth/${id}/timeline`);
    const rows = tl.events.filter((e) => e.context.data.eventType === "liquidation" && e.context.data.poolWide);
    if (rows.length === 1 && rows[0].context.data.emptiesPosition) got.push(id);
  }
  check("the pool-wide Liquidate is a row on its twelve positions", got.length === 12, got.join(","));
}
const p154 = await readPosition("/ethereum/fx/wsteth-154", { first: /Liquidat|written off/i });
sound("154", p154);
checkRows(
  p154,
  "154: the 19 Mar 2025 pool-wide liquidation wrote off 287.882 fxUSD",
  /Debt written off/i.test(p154.text) &&
    /The whole pool: a keeper \([^)]*\) liquidated from the top tick down, including tick #\d+, where this position’s shares sat/.test(
      p154.text,
    ) &&
    /This position: its debt fell by 287\.882 fxUSD to 0/.test(p154.text),
);
check(
  "154: counted among its liquidations; the call that took nothing is not",
  /Liquidated 3 times/.test(p154.overview),
);
checkRows(
  p154,
  "154 r3: the pool-wide row says the debt was written off onto the debt index",
  /debt written off/i.test(p154.text) &&
    /that repaid 0\.028 fxUSD of debt[\s\S]{0,400}fell by more than the whole run repaid[\s\S]{0,200}through its debt index/.test(
      p154.text,
    ),
);
check(
  "154 r3: the note adds the pool-wide write-off to what rebalances cleared, 22,954.97 fxUSD",
  /cleared (23(\.0)?|22\.9\d?)K fxUSD of its debt and added 1\.88\d* fxUSD of other positions' bad debt/.test(
    p154.overview,
  ),
);
checkRows(
  p154,
  "154 r3: the empty liquidation keeps its row and says so",
  /reached position #154 with nothing left to take/.test(p154.text) &&
    /Its debt of 287\.882 fxUSD stayed/.test(p154.text),
);
checkRows(p154, "154 r3: dust after the first liquidation reads 'dust left'", /dust left/.test(p154.text));

// ── round 3: wsteth-243 ─────────────────────────────────────────────────────
// Of its 140 rebalances, only the first pair in one block is selected.
const tl243 = await json("/api/fx/position/wsteth/243/timeline");
const rebalances243 = tl243.events.filter((e) => e.context.data.eventType === "tickRebalance");
const shared243 = rebalances243.find((e, i) => rebalances243[i + 1]?.blockNumber === e.blockNumber)?.blockNumber;
const want243 = new Set(
  tl243.events
    .filter((e) => e.context.data.eventType !== "tickRebalance" || e.blockNumber === shared243)
    .map((e) => e.id),
);
const p243 = await readPosition("/ethereum/fx/wsteth-243", {
  wanted: (id) => want243.has(id),
  first: /Liquidat|Rebalanced/,
});
sound("243", p243);
check(
  "243 r3: two liquidations counted, the rule in the tip",
  /Liquidated 2 times\. Counts the liquidations that took collateral or repaid debt/.test(p243.overview),
);
checkRows(
  p243,
  "243 r3: the 05:36 call is a row that found nothing",
  /reached position #243 with nothing left to take/.test(p243.text),
);
check(
  "243 r3: the note keeps the earlier liquidations apart and totals the pool's moves since the last opening",
  /An earlier loan on this position was liquidated 2 times, last on 3 Feb 2025\./.test(p243.overview) &&
    /the pool took [\d.]+ stETH of its collateral, cleared 5\.5K fxUSD of its debt and added 0\.02 fxUSD of other positions' bad debt since the position was last opened\./.test(
      p243.overview,
    ),
);
check(
  "243 r3: the flows in Chart name rebalances and redemptions apart",
  /Cleared by rebalances/.test(p243.flows) && /Cleared by redemptions/.test(p243.flows),
);
check(
  "243 r3: the position today in full sets what rebalances cost against the pool's bounty",
  /collateral rebalances took was worth [\d,.]+ fxUSD, [\d,.]+ fxUSD more than the [\d,.]+ fxUSD of debt they cleared\. The pool's 2\.5% bounty/.test(
    p243.flows,
  ),
);
check(
  "243 r3: the collateral's tip gives the withdrawal limit",
  /The owner can withdraw collateral while the LTV afterwards is at or under [\d.]+%/.test(p243.overview),
);
checkRows(
  p243,
  "243 r3: same-block rebalances state the change once",
  /both in this block/.test(p243.text) && /included above/.test(p243.text),
);
checkRows(p243, "243 r3: dust after liquidation 1", /dust left/.test(p243.text));
check(
  "243 r3: the LTV's tip names the position's tick",
  /The position sits in the pool's tick #\d+\./.test(p243.overview),
);
// The head is words (decision 0045): a tick's or the pool's totals are in the
// Explanation, none on the row.
checkRows(p243, "243 r3: rebalance rows read Rebalanced", /Rebalanced/.test(p243.text));
checkAbsent(p243, "243 r3: no tick or pool total in a row's head", !/Pool cleared|Tick cleared/.test(p243.text));

// ── the listing: a table of stored values ───────────────────────────────────
const pList = await readPage("/ethereum/fx", async (pg) => {
  await pg.waitForSelector("tr[data-position-row]");
  return pg.$$eval("tr[data-position-row]", (trs) =>
    trs.slice(0, 6).map((tr) => ({
      held: tr.querySelector('[data-col="supplied"] [title*=" "]')?.getAttribute("title") ?? "",
      usd: Number(tr.querySelector("[data-stored-usd]")?.getAttribute("data-stored-usd")),
    })),
  );
});
{
  // The pool header names its stored price and block; a row's stored dollars are
  // its collateral at that price, to the figures the cell prints.
  const prices = Object.fromEntries(
    [...pList.text.matchAll(/(stETH|WBTC) \$([\d,]+(?:\.\d{2,6})?) @ [\d,]+/g)].map((m) => [
      m[1],
      Number(m[2].replace(/,/g, "")),
    ]),
  );
  const rows = pList.looked;
  const scale = { K: 1e3, M: 1e6, B: 1e9 };
  const off = rows.filter((r) => {
    const m = r.held.match(/^([\d.,]+)([KMB]?) (WBTC|stETH)$/);
    if (!m) return true;
    const usd = Number(m[1].replace(/,/g, "")) * (scale[m[2]] ?? 1) * prices[m[3]];
    return !(usd > 0) || Math.abs(usd - r.usd) > usd * 0.005;
  });
  check(
    "listing: rows value collateral at the pool's stored price, block named",
    prices.stETH > 0 && prices.WBTC > 0 && rows.length > 0 && off.length === 0,
    `prices ${JSON.stringify(prices)}; ${rows.length} rows, off: ${off.map((r) => `${r.held} $${r.usd}`).join("; ")}`,
  );
}
{
  const r = await hostFetch(BASE + "/ethereum/fx/positions/wsteth-243", { redirect: "manual" });
  check(
    "r3: /ethereum/fx/positions/<slug> redirects to the position",
    r.status >= 300 && r.status < 400 && /\/ethereum\/fx\/wsteth-243$/.test(r.headers.get("location") ?? ""),
    `${r.status} ${r.headers.get("location")}`,
  );
}
{
  const tl = await json("/api/fx/position/wsteth/177/timeline");
  const red = tl.events.filter((e) => e.context.data.redemption);
  check("177: the March 2025 redemptions are rows", red.length === 3, `${red.length}`);
}

const p137 = await readPosition("/ethereum/fx/wsteth-137", { first: /Liquidat|Reopened/ });
sound("137", p137);
checkRows(
  p137,
  "137: the liquidation says wstETH to the keeper, its stETH worth and the protocol's share",
  /received 0\.127 wstETH \(0\.151 stETH at this block’s rate\)/.test(p137.text) &&
    /The protocol kept 0\.000583 stETH, its 10% share of the liquidation bounty/.test(p137.text),
);
checkRows(p137, "137: the unpaid 1.234 fxUSD is named", /did not cover the last 1\.234 fxUSD of debt/.test(p137.text));
checkRows(
  p137,
  "137: the reopened row says so",
  /Reopened position/.test(p137.text) && /14 days\s+after its last loan was opened/.test(p137.overview),
);
checkAbsent(p137, "137: 'seizure is quoted' copy is gone", !/quoted in the pool/.test(p137.text + p137.overview));

// The pools roster (A1) and a pool's page (A2), ui-jobs 549/550.
const pPools = await readPage("/ethereum/fx/pools");
// wsteth-243's tick as its page states it today; a rebalance of the tick
// moves the position to another one.
const tick243 = p243.overview.match(/the pool's tick #(\d+)\./)?.[1];
check("pools r3: wsteth-243's page names its tick", tick243 != null);
// The pool's page is opened by a link from before the pool pages, which lands
// on it at the tick; opened straight where the link does not land.
const POOL = "/ethereum/fx/pools/wsteth";
const pPool = await readPage(`/ethereum/fx/pools?pool=wsteth&tick=${tick243}`, async (pg) => {
  const landed = new URL(pg.url()).pathname;
  if (landed !== POOL) {
    await pg.goto(`${BASE}${POOL}?tick=${tick243}`, { waitUntil: "domcontentloaded", timeout: 180000 });
    await pg.waitForTimeout(3000);
  }
  const row = await pg
    .locator(`#tick-wsteth-${tick243}`)
    .innerText({ timeout: 5000 })
    .catch(() => "");
  return { landed, row };
});
check("pools r3: an old ?pool=&tick= link opens the pool's page", pPool.looked.landed === POOL, pPool.looked.landed);
check(
  "pools r3: a linked tick is marked",
  /the position’s tick/.test(pPool.looked.row),
  pPool.looked.row.split("\n").join(" "),
);
check(
  "pools: redemption state follows isRedeemAllowed, on the roster and the pool page",
  [pPools.text, pPool.text].every((t) =>
    terms.redeemAllowed
      ? /Redemption open/.test(t)
      : /Redemption closed: it opens only while fxUSD trades below its peg/.test(t),
  ),
);
check(
  "pools: each head opens its pool's page",
  /View wstETH pool/.test(pPools.text) && /View WBTC pool/.test(pPools.text),
);
check(
  "pool page: the reconcile card says it in words, the raw share totals in its receipt",
  /Reconciles: every debt share sits in one tick\./.test(pPool.text) && !/\d{20,}/.test(pPool.text),
);
check(
  "pool page: no contract or feed names on the surface",
  !/Chainlink|AaveFundingPool|getPrice|tickBitmap/.test(pPool.text),
);
{
  const info = await readPage("/ethereum/fx/info");
  check("info: shorts are named as not covered", /short positions live in a separate part/.test(info.text));
  check(
    "info: How Rails reads it names the pools and the oracle",
    /How Rails reads it/.test(info.text) && /Each pool’s price oracle|Each pool's price oracle/.test(info.text),
  );
}
check(
  "pool page: default fees are stated",
  pPool.text.includes(
    `borrow ${(terms.fees.borrow * 100).toFixed(1)}% · repay ${(terms.fees.repay * 100).toFixed(1)}%`,
  ),
);

// ── round 4: wsteth-1801 (ownership transfer) and wsteth-1 (closed twice) ───
{
  const tl = await json("/api/fx/position/wsteth/1801/timeline");
  const ops = tl.events.filter((e) => e.context.data.eventType === "operate");
  const opBlocks = ops.map((e) => e.blockNumber);
  const st = await json(`/api/chain/fx/event-state?pool=wsteth&id=1801&blocks=${opBlocks.join(",")}`);
  let inTx = 0;
  let deposited = 0;
  // Between two transactions: the read after one less the read before the next.
  const quiet = (blocks, reads, settled) => {
    const at = [...new Set(blocks)].sort((a, b) => a - b);
    const held = (b) => Number(reads[String(b)]?.colls ?? 0) / 1e18;
    return at.reduce((t, b, i) => t + held(b) - (i + 1 < at.length ? held(at[i + 1] - 1) : settled), 0);
  };
  for (const e of ops) {
    const b = st.reads[String(e.blockNumber - 1)];
    const a = st.reads[String(e.blockNumber)];
    const rate = W(a.rate);
    const moved = Number(e.context.data.collDelta) * rate;
    deposited += moved;
    inTx += W(b.colls) - W(a.colls) + moved;
  }
  const settled = tl.position.settled.colls;
  const between = quiet(opBlocks, st.reads, settled);
  check(
    "1801 r4 P1: funding inside the transactions plus the stretches is the whole collateral gap (chain, block − 1 reads)",
    near(deposited - settled, between + inTx, 1e-6) && near(inTx, 0.0153, 0.0002),
    `deposited-net ${deposited.toFixed(6)} − settled ${settled.toFixed(6)} = ${(deposited - settled).toFixed(6)}; between ${between.toFixed(6)} + inside ${inTx.toFixed(6)}`,
  );
  // The 21 Sep borrow, block 26,025,274 (the position closed at 26,204,855).
  const last = ops.find((e) => e.blockNumber === 26025274);
  const sb = st.reads[String(last.blockNumber - 1)];
  const sa = st.reads[String(last.blockNumber)];
  check(
    "1801 r4 P1: the 21 Sep borrow moves collateral 99.815 → 99.808 (funding booked in the transaction)",
    near(W(sb.colls), 99.8148, 0.0002) && near(W(sa.colls), 99.8075, 0.0002),
    `${W(sb.colls).toFixed(4)} → ${W(sa.colls).toFixed(4)}`,
  );
  const fee = await json(
    `/api/chain/fx/event-state?pool=wsteth&id=1801&blocks=${last.blockNumber}&tx=${last.id.split(":")[0]}`,
  );
  check(
    "1801 r4 P3: the caller is 0xb753…067e on the pool's default schedule (0 on a deposit)",
    fee.fees?.caller === "0xb753366082466c4b5984312f0c4bb97554be067e" &&
      fee.fees.custom === false &&
      fee.fees.supply === 0 &&
      near(fee.fees.borrow, 0.005, 1e-9),
    JSON.stringify(fee.fees),
  );
  // The position closed at block 26,204,855: its tick is read at the block before.
  const tk = await json(`/api/chain/fx/event-state?pool=wsteth&id=1801&blocks=26204854&prices=1&tick=1`);
  const rd = tk.reads["26204854"];
  check(
    "1801 r4 P7: tick 4748 with 80 debt ticks above it at the block before the close",
    rd.tick === 4748 && rd.ticksAbove === 80,
    `${rd.tick}, ${rd.ticksAbove} above`,
  );

  const p = await readPosition("/ethereum/fx/wsteth-1801", { first: /Transferred|Borrow|Repa/ });
  sound("1801 r4", p);
  const took = Number(/the pool took ([\d.]+) stETH of its collateral\./.exec(p.overview)?.[1]);
  check(
    "1801 r4 P1: the note states the whole gap, and no debt cleared",
    near(took, between + inTx, 0.006),
    `${took} vs ${(between + inTx).toFixed(6)}`,
  );
  check(
    "1801 r4 P2: the note names the holder once",
    p.overview.split("Held by 0xc32b…5fa3 since 4 Aug 2026, opened by 0xc563…b9cd.").length === 2,
  );
  // The position closed on 16 Oct 2026 (block 26,204,855): its overview
  // states the holder and none of the redemption state; the transfer row names both holders.
  checkRows(
    p,
    "1801 r4 P2: the ownership row names the previous holder and the new one",
    /Position #1801 changed hands: it moved from 0xc563…b9cd to 0xc32b…5fa3\./.test(p.text),
  );
  checkRows(
    p,
    "1801 r4 P3: rows name the caller as the f(x) router and the holder who called it",
    /the f\(x\) router \(0xb753…067e\), which the holder at the time \(0xc563…b9cd\) called, on the pool's default schedule \(0\.5% of a borrow, 0\.2% of a repayment and nothing on a deposit or a withdrawal\)/.test(
      p.text,
    ),
  );
  checkRows(
    p,
    "1801 r4 P4: the borrow and repay equations",
    /The debt rose by 40,000 fxUSD, the whole amount borrowed; the 200 fxUSD fee came out of the fxUSD minted, so the caller received 39,800\./.test(
      p.text,
    ) &&
      /The debt fell by 60,882\.095 fxUSD, the amount repaid; the 121\.764 fxUSD fee was paid on top, so the caller paid 61,003\.859\./.test(
        p.text,
      ),
  );
  check("1801 r4 P7: a closed position states no redemption state", !/Redemption is/.test(p.overview));
  checkRows(p, "1801 r4 P9: the transfer row reads Transferred · to", /Transferred\s*·\s*to\s*0x/.test(p.text));
  checkAbsent(p, "1801 r4 P9: no row reads Ownership Transfer", !/Ownership Transfer/.test(p.text));
  // The text: funding is the pool's one move here.
  check(
    "1801 r4 P9: the text names funding and no rebalance or redemption",
    /taken as funding/.test(p.flows) && !/by rebalances|by redemptions/i.test(p.flows),
  );

  const t1 = await json("/api/fx/position/wsteth/1/timeline");
  const ops1 = t1.events.filter((e) => e.context.data.eventType === "operate");
  const st1 = await json(
    `/api/chain/fx/event-state?pool=wsteth&id=1&blocks=${ops1.map((e) => e.blockNumber).join(",")}`,
  );
  let in1 = 0;
  for (const e of ops1) {
    const b = st1.reads[String(e.blockNumber - 1)];
    const a = st1.reads[String(e.blockNumber)];
    if (!b?.colls || !a?.colls || Number(b.colls) === 0) continue;
    const d = e.context.data;
    // The old manager emitted a withdrawal net of the fee it kept (protocolFees, wstETH).
    const cd = Number(d.collDelta) - (Number(d.collDelta) < 0 ? Number(d.protocolFees ?? 0) : 0);
    in1 += W(b.colls) - W(a.colls) + cd * W(a.rate);
  }
  const between1 = quiet(
    ops1.map((e) => e.blockNumber),
    st1.reads,
    t1.position.settled.colls,
  );
  check(
    "wsteth-1 r4 P1: funding between and inside the transactions is 0.0077 stETH (the reader's 0.0071 summed rounded cells)",
    near(between1 + in1, 0.0077, 0.0002),
    `between ${between1.toFixed(6)} + inside ${in1.toFixed(6)} = ${(between1 + in1).toFixed(6)}`,
  );
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed${notChecked ? `, ${notChecked} not checked (rows left unread)` : ""}`);
if (pass === 0) process.exit(2);
// A check left NOT CHECKED is no pass: the run is incomplete.
process.exit(fail ? 1 : notChecked ? 2 : 0);
