// Polaris — the listing table's stored dollars and its sorts, the share card's
// ratio and the position page's price strip.
// ---------------------------------------------------------------------------
//   1. First page of /sepolia/polaris: every row's collateral and debt dollars
//      are the ones /api/polaris/positions?withUsd=1 answers, and the page makes
//      no /api/chain/polaris/markets read.
//   5. The OG image route returns 200 + image/png; the share-card MODEL is
//      asserted directly in a node child (a PNG cannot be read for text) with
//      a stubbed overlay — present, stale, and absent — and with a stubbed live
//      window.
//   6. /sepolia/polaris/usdp/8's price strip lists pETH and USDp.
//   8. The ratio sort orders one market's rows by coll ÷ debt.
//   9. The Debt $0 range lists collateral-only rows.
//
// Run:  BASE=http://localhost:3414 node scripts/verify/verify-polaris-listing-ratio.mjs

import { chromium } from "./lib/browser.mjs";
import { hostFetch } from "./lib/host.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3000";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, "..", "..");

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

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

/** Every row of the table: its (market, cdpId) and its two stored dollars. */
const readRows = (page) =>
  page.$$eval("tr[data-position-row]", (trs) =>
    trs.map((tr) => {
      const href = tr.querySelector("a[data-row-link]")?.getAttribute("href") ?? "";
      const id = /\/sepolia\/polaris\/(usdp|goldp)\/(\d+)(?:[?#]|$)/.exec(href);
      const usd = (col) =>
        tr.querySelector(`[data-col="${col}"] [data-stored-usd]`)?.getAttribute("data-stored-usd") ?? null;
      return { key: id ? `${id[1]}:${id[2]}` : null, coll: usd("supplied"), debt: usd("debt") };
    }),
  );

async function openListing(context, url) {
  const page = await context.newPage();
  const boardReads = [];
  page.on("request", (r) => r.url().includes("/api/chain/polaris/markets") && boardReads.push(r.url()));
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.locator("tr[data-position-row]").first().waitFor({ state: "visible", timeout: 120000 });
  await page.waitForTimeout(3000);
  return { page, boardReads };
}

console.log("Polaris — the listing's stored dollars and sorts\n");
console.log(`BASE ${BASE}\n`);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 } });

// ── 1. the first page of the listing ───────────────────────────────────────
// Asked before and after the page is read, since the top of "recent" rotates.
const LISTING_Q =
  "/api/polaris/positions?deployment=sepolia-2026-08&status=open&sortBy=recent&sortOrder=desc&limit=100&offset=0&withUsd=1";
const stored = {};
const readStored = async () => {
  for (const r of (await api(LISTING_Q)).data ?? []) (stored[`${r.market}:${r.cdpId}`] ??= []).push(r);
};
await readStored();
{
  const { page, boardReads } = await openListing(context, `${BASE}/sepolia/polaris`);
  const rows = await readRows(page);
  await readStored();
  const known = rows.filter((r) => stored[r.key]);
  // An empty side draws no dollars.
  const same = (shown, usd) => (shown == null ? !(usd > 0) : Math.abs(Number(shown) - usd) <= 0.01 * usd);
  const off = known.filter((r) => !stored[r.key].some((s) => same(r.coll, s.collUsd) && same(r.debt, s.debtUsd)));
  check("1a. the first page's rows are the route's", known.length > 0, `${known.length} of ${rows.length} matched`);
  check(
    "1b. every row's dollars are the route's stored ones",
    known.length > 0 && known.some((r) => Number(r.coll) > 0) && off.length === 0,
    off.map((r) => `${r.key} ${r.coll}/${r.debt}`).join(" ; "),
  );
  check("1c. the listing reads no market board", boardReads.length === 0, `${boardReads.length} reads`);
  await page.close();
}

// ── 5. the share card ──────────────────────────────────────────────────────
// The OG route's URL carries a generated suffix in dev
// (…/opengraph-image-<hash>?<id>), so it is read off the page's own og:image
// meta rather than guessed.
const pageHtml = await (await hostFetch(`${BASE}/sepolia/polaris/usdp/8`)).text();
const ogUrl = (/og:image" content="([^"]+)"/.exec(pageHtml)?.[1] ?? "").replace(/&amp;/g, "&");
const og = ogUrl ? await hostFetch(ogUrl) : null;
check(
  "5a. the OG image route returns 200 image/png",
  og?.status === 200 && (og.headers.get("content-type") ?? "").includes("image/png"),
  `${ogUrl || "no og:image meta"} → ${og?.status} ${og?.headers.get("content-type")}`,
);

// The PNG carries no readable text, so the MODEL is asserted directly: a node
// child strips the types and calls polarisShareCardModel with a stubbed board.
const MODEL_PROBE = `
import { register } from "node:module";
import { pathToFileURL } from "node:url";
const ROOT = pathToFileURL(${JSON.stringify(REPO)} + "/").href;
const hook = \`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = \${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  // Both alias and RELATIVE specifiers: the model's import graph reaches
  // modules that import their neighbours as "./x", and an extensionless
  // relative specifier is a hard resolve error under type stripping.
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
const { polarisShareCardModel } = await import(ROOT + "lib/polaris/share-card.ts");
const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
const row = { market: "usdp", stableSymbol: "USDp", cdpId: "8", status: "open", coll: 100, debt: 200000, peakColl: 100, peakDebt: 200000 };
const live = { blockNumber: 1, chainStale: false, markets: [{ market: "usdp", price: { pethInDebt: 6000 } }] };
const stale = { blockNumber: 1, chainStale: true, markets: [] };
const win = (sinceOpen) => ({ sinceOpen, feed: 1200, protocol: -300, total: 900, to: { timestamp: 1760000000 } });
const closed = { ...row, status: "closed" };
const opened = polarisShareCardModel(POLARIS_2026_08, row, live, win(true));
console.log("RESULT " + JSON.stringify({
  withBoard: polarisShareCardModel(POLARIS_2026_08, row, live).stats,
  stale: polarisShareCardModel(POLARIS_2026_08, row, stale).stats,
  absent: polarisShareCardModel(POLARIS_2026_08, row).stats,
  windowOpen: opened.stats,
  windowAsOf: opened.asOf.getTime(),
  windowTouch: polarisShareCardModel(POLARIS_2026_08, row, live, win(false)).stats,
  closedPlain: polarisShareCardModel(POLARIS_2026_08, closed, live).stats,
  closedWindow: polarisShareCardModel(POLARIS_2026_08, closed, live, win(true)).stats,
}));
`;
const probe = spawnSync(
  process.execPath,
  ["--experimental-strip-types", "--input-type=module", "--eval", MODEL_PROBE],
  {
    cwd: REPO,
    encoding: "utf8",
    timeout: 120000,
  },
);
const probeLine = /RESULT (\{.*\})/.exec(probe.stdout ?? "");
if (!probeLine) {
  check("5b. the share-card model probe runs", false, (probe.stderr ?? "").slice(-500));
} else {
  const got = JSON.parse(probeLine[1]);
  // 100 pETH at 6,000 USDp against 200,000 USDp of debt = 300.0%, restated here.
  const want = ((100 * 6000) / 200000) * 100;
  const stat = got.withBoard.find((s) => s.label === "Collateral ratio");
  check(
    "5b. the share card carries the ≈ ratio stat when the board is present",
    stat != null && stat.value === `≈ ${want.toFixed(1)}%`,
    JSON.stringify(got.withBoard),
  );
  check(
    "5c. a stale or absent board drops the stat, and the card still renders",
    got.stale.every((s) => s.label !== "Collateral ratio") &&
      got.absent.every((s) => s.label !== "Collateral ratio") &&
      got.stale.length === 2 &&
      got.absent.length === 2,
    JSON.stringify({ stale: got.stale, absent: got.absent }),
  );
  // The live window's card: the row's words (components/protocol/polaris/
  // polaris-since-last-touch.tsx — "The feed:", "The protocol's legs",
  // "Change in equity at the feed", and "Since its open" / "Since its last
  // touch"), in the row's order, the signs written out, and no percentage.
  const labels = (stats) => stats.map((s) => s.label);
  const wantLabels = (since) => [`${since}, the feed`, "The protocol\u2019s legs", "Change in equity at the feed"];
  check(
    "5d. with a live window an open CDP's card states the feed, the protocol's legs and the change, in the row's words",
    JSON.stringify(labels(got.windowOpen)) === JSON.stringify(wantLabels("Since its open")) &&
      JSON.stringify(labels(got.windowTouch)) === JSON.stringify(wantLabels("Since its last event")) &&
      /^\+.* USDp$/.test(got.windowOpen[0].value) &&
      /^\u2212.* USDp$/.test(got.windowOpen[1].value) &&
      /^\+.* USDp$/.test(got.windowOpen[2].value) &&
      got.windowOpen.every((s) => !s.value.includes("%")),
    JSON.stringify({ open: got.windowOpen, touch: got.windowTouch }),
  );
  check(
    "5e. the window's card is stamped at the head block's time",
    got.windowAsOf === 1760000000 * 1000,
    String(got.windowAsOf),
  );
  check(
    "5f. a closed CDP's card is unchanged by a window",
    JSON.stringify(got.closedWindow) === JSON.stringify(got.closedPlain),
    JSON.stringify({ plain: got.closedPlain, window: got.closedWindow }),
  );
}

// ── 6. the position page's price strip ─────────────────────────────────────
const page6 = await context.newPage();
await page6.goto(`${BASE}/sepolia/polaris/usdp/8`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page6.waitForTimeout(6000);
// The strip (`[data-latest-prices]`, H7.2) stands up to three prices inline
// (`[data-latest-price]`) and the rest behind a "+N" trigger (ui-jobs 856).
// Where a trigger is drawn, open it, pressing until it reads open.
const pricesTrigger = page6.locator("[data-latest-prices] button[aria-haspopup]").first();
if ((await pricesTrigger.count()) > 0)
  for (let i = 0; i < 6 && (await pricesTrigger.getAttribute("aria-expanded").catch(() => null)) !== "true"; i++) {
    await pricesTrigger.click({ timeout: 10000 }).catch(() => {});
    await page6.waitForTimeout(800);
  }
const strip = await page6.evaluate(() => {
  const inline = [...document.querySelectorAll("[data-latest-prices] [data-latest-price]")].map((el) => ({
    symbol: el.getAttribute("data-latest-price"),
    text: (el.textContent ?? "").trim(),
  }));
  const pills = [...document.querySelectorAll("span[title]")]
    .filter((el) => el.className.includes("tabular-nums") && el.className.includes("cursor-default"))
    .map((el) => ({ symbol: el.getAttribute("title"), text: (el.textContent ?? "").trim() }));
  return [...inline, ...pills];
});
check(
  "6. usdp/8's price strip lists pETH and USDp",
  strip.some((p) => p.symbol === "pETH") && strip.some((p) => p.symbol === "USDp"),
  JSON.stringify(strip),
);
await page6.close();

// ── 8. the ratio sort (server 71a0e40): within one market the ratio order is
//       the coll ÷ debt order, so the index sorts it with no price. Ascending
//       surfaces the CDPs nearest the floor; a zero-debt CDP has no ratio and
//       goes last either way. Expected order restated here from the listing
//       response's own coll and debt, never from the page. ──────────────────
{
  const asc = await api(
    "/api/polaris/positions?deployment=sepolia-2026-08&market=usdp&status=open&sortBy=ratio&sortOrder=asc&limit=100&offset=0",
  );
  const rowsAsc = asc.items ?? asc.positions ?? asc.data ?? [];
  const quot = (r) => (Number(r.debt) > 0 ? Number(r.coll) / Number(r.debt) : null);
  const qs = rowsAsc.map(quot);
  const monotone = qs.every((q, i) => i === 0 || q == null || (qs[i - 1] != null && qs[i - 1] <= q + 1e-12));
  check(
    "8a. the index answers sortBy=ratio ascending in coll ÷ debt order (100 rows, no zero-debt row ahead of a priced one)",
    rowsAsc.length === 100 && monotone && qs[0] != null,
    `first ${rowsAsc[0]?.cdpId} at ${qs[0]?.toFixed(6)}, last ${rowsAsc[99]?.cdpId} at ${qs[99]?.toFixed(6)}`,
  );
  const total = asc.pagination?.total ?? 0;
  const tail = await api(
    `/api/polaris/positions?deployment=sepolia-2026-08&market=usdp&status=open&sortBy=ratio&sortOrder=asc&limit=3&offset=${Math.max(total - 3, 0)}`,
  );
  const tailRows = tail.items ?? tail.positions ?? tail.data ?? [];
  check(
    "8b. the tail of the ascending order is the zero-debt CDPs (no ratio sorts last)",
    tailRows.length === 3 && tailRows.every((r) => Number(r.debt) === 0),
    tailRows.map((r) => `${r.cdpId}: debt ${r.debt}`).join(", "),
  );

  const { page: page8 } = await openListing(context, `${BASE}/sepolia/polaris?market=usdp&sortBy=ratio&sortOrder=asc`);
  // The sort is one pill (N1.3, ui-jobs 681), found by its hook. The resting
  // sort draws its arrow alone (ui-jobs 801), so the key's label is read from
  // the accessible name, "Sort: Ratio, ascending".
  const readSortLabel = (page) =>
    page.evaluate(() => {
      const name = document.querySelector("[data-sort-pill]")?.getAttribute("aria-label") ?? "";
      return /^Sort: (.+), (?:ascending|descending)$/.exec(name)?.[1] ?? "";
    });
  const sortLabel = await readSortLabel(page8);
  check("8c. the sort control reads Ratio with a market chosen", sortLabel === "Ratio", `"${sortLabel}"`);
  const rows8 = await readRows(page8);
  const want8 = rowsAsc.slice(0, rows8.length).map((r) => `usdp:${r.cdpId}`);
  check(
    "8d. the page's rows are the index's, lowest ratio first",
    rows8.length > 0 && rows8.map((r) => r.key).join() === want8.join(),
    `first ${rows8[0]?.key} vs ${want8[0]}`,
  );
  await page8.close();

  const { page: page8b } = await openListing(context, `${BASE}/sepolia/polaris?sortBy=ratio&sortOrder=asc`);
  const bareLabel = await readSortLabel(page8b);
  check(
    "8f. with no market chosen the ratio sort is not offered (the two markets' quotients are not comparable)",
    bareLabel !== "Ratio",
    `sort control reads "${bareLabel}"`,
  );
  await page8b.close();
}

// ── 9. the Debt facet is the Borrowing / Collateral-only pair, and there is no
//       History facet (server 53dbf65 + web: "ever liquidated" is Closed with
//       the "Closed by liquidation" switch on Polaris, ui-jobs 805 — the NFT is
//       burned, the id never reused). ─────────────────────────────────────────
{
  const all = await api("/api/polaris/positions?deployment=sepolia-2026-08&status=open&limit=1");
  const borrowing = await api("/api/polaris/positions?deployment=sepolia-2026-08&status=open&hasDebt=1&limit=1");
  const collOnly = await api("/api/polaris/positions?deployment=sepolia-2026-08&status=open&hasDebt=0&limit=100");
  const nAll = all.pagination?.total ?? -1;
  const nB = borrowing.pagination?.total ?? -1;
  const nC = collOnly.pagination?.total ?? -1;
  check(
    "9a. the web route forwards both debt values, and the two sets partition the open CDPs",
    nAll > 0 && nB > 0 && nC > 0 && nB + nC === nAll,
    `open ${nAll} = borrowing ${nB} + collateral-only ${nC}`,
  );
  const rowsC = collOnly.items ?? collOnly.positions ?? collOnly.data ?? [];
  check(
    "9b. every collateral-only row the index answers has zero debt and some collateral",
    rowsC.length > 0 && rowsC.every((r) => Number(r.debt) === 0 && Number(r.coll) > 0),
    `${rowsC.length} rows; first ${rowsC[0]?.cdpId} coll ${rowsC[0]?.coll} debt ${rowsC[0]?.debt}`,
  );

  const { page: page9 } = await openListing(context, `${BASE}/sepolia/polaris?debt=collateral-only`);
  const rows9 = await readRows(page9);
  check(
    "9c. the Collateral-only view's rows carry no debt dollars",
    rows9.length > 0 && rows9.every((r) => r.debt == null),
    `${rows9.length} rows`,
  );
  const chrome9 = await page9.evaluate(() => {
    const text = (document.body.innerText ?? "").replace(/\s+/g, " ");
    const facetButtons = [...document.querySelectorAll("button")].map((b) => (b.textContent ?? "").trim());
    return {
      // The Size pill (N1.10, ui-jobs 681) names the Debt range it holds.
      chip: /Debt \$0(?!\.?\d)/.test(
        document.querySelector('[data-filter-pill="Size"] [data-pill-open]')?.getAttribute("aria-label") ?? "",
      ),
      history: facetButtons.some((t) => /^History\b/.test(t)) || /Liquidated before/.test(text),
      hasDebtLabel: /\bHas debt\b/.test(text),
    };
  });
  check(
    '9d. the view draws its Size pill set to "Debt $0" (the Size range, ui-jobs 354, 681)',
    chrome9.chip,
    JSON.stringify(chrome9),
  );
  check(
    '9e. no History facet and no "Liquidated before" anywhere on the listing; the old "Has debt" label is gone',
    !chrome9.history && !chrome9.hasDebtLabel,
    JSON.stringify(chrome9),
  );
  await page9.close();
}

await context.close();
await browser.close();

console.log(failures ? `\n${failures} CHECK(S) FAILED of ${checked}` : `\nALL ${checked} CHECKS PASS`);
process.exit(failures ? 1 : 0);
