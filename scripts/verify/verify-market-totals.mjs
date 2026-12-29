#!/usr/bin/env node
// A market's dollar totals and the reserves they leave out, on the Ethereum
// Aave V3 market pages (Core, Prime, EtherFi) and SparkLend's: lib/shared/
// left-out.ts, lib/aave-family/product.tsx (TO-DO-ui-jobs 1152). A reserve
// that holds an amount with no usable oracle price is left out of that side's
// dollar total, and the total says so: under the figure ("without A, B and 2
// more", `[data-total-unpriced]`), in its tip, in the market's (i) and in the
// total's receipt. Utilisation is "—" where the two totals leave out different
// reserves, and a side with no priced reserve is "—", never $0.
//
// Not covered here: the same line on the Compound V2, Moonwell and Dolomite
// market pages ("market" for "reserve"), and Base Moonwell, which names none.
//
// §1 holds each page to the market read it was served: the reserves left out
// are worked out from that read here, with the page's rule restated, and the
// page must name those and no others. §2 serves the Core page that read again with
// prices taken away: one reserve supplied and borrowed, one supplied only,
// three, four, then every reserve.
//
// Reads: live, each page's market read is read once (4 /api reads, no more for
// §2). SAVED=<file> answers every market read from the file instead, so no
// market is read (the page's other /api reads, such as block times, still go
// out); scripts/verify/fixtures/aave-v3-market-core.json is a small
// made-up market for that (no chain figures).
//
// Usage: BASE=http://localhost:3000 [SAVED=…] [SHOT=core-head.png] [CASES=3] node scripts/verify/verify-market-totals.mjs
import { readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { ARMED, receiptIn } from "./lib/prov-inspector.mjs";

const PAGES = [
  ["Aave V3 Core", "/ethereum/aave-v3/markets?market=core", "/api/chain/aave-v3/market"],
  ["Aave V3 Prime", "/ethereum/aave-v3/markets?market=prime", "/api/chain/aave-v3/market?market=prime"],
  ["Aave V3 EtherFi", "/ethereum/aave-v3/markets?market=etherfi", "/api/chain/aave-v3/market?market=etherfi"],
  ["SparkLend", "/ethereum/spark/markets", "/api/chain/spark/market"],
];
/** CASES=3,5: only those of §2's cases (by number), for a short run. */
const CASES = process.env.CASES ? new Set(process.env.CASES.split(",").map((c) => c.trim())) : null;
const SAVED = process.env.SAVED ? JSON.parse(readFileSync(process.env.SAVED, "utf8")) : null;

let passed = 0;
let failed = 0;
let notChecked = 0;
const check = (name, ok, detail = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
};
const skip = (name, why) => {
  notChecked++;
  console.log(`NOT CHECKED  ${name} — ${why}`);
};

/** The route's path and its `market`, for matching a request. */
const routeKey = (url) => {
  const u = new URL(url, "http://x");
  const m = u.searchParams.get("market");
  return u.pathname + (m ? `?market=${m}` : "");
};

// ── The page's rule, restated (lib/shared/left-out.ts, aave-market-view.ts) ──
const named = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));
const withoutWords = (xs) =>
  xs.length > 3 ? `without ${xs.slice(0, 2).join(", ")} and ${xs.length - 2} more` : `without ${named(xs)}`;
const REASONS = [
  ["zero", "whose oracle price is 0"],
  ["unread", "whose oracle price was not read"],
  [undefined, "with no usable oracle price"],
];
const noPriceWords = (rows) =>
  `The dollar total leaves out ${named(
    REASONS.map(([why, words]) => [words, rows.filter((r) => r.noPrice === why)])
      .filter(([, of]) => of.length > 0)
      .map(
        ([words, of], i) =>
          `${of.length}${i ? "" : of.length === 1 ? " reserve" : " reserves"} ${words} (${named(symbols(of))})`,
      ),
  )}.`;
const symbols = (rows) => [...new Set(rows.map((r) => r.symbol))];
const priced = (r) => r.priceUsd != null && r.priceUsd > 0;
/** The reserves a side leaves out, in the page's row order (supplied dollars,
 *  then supplied tokens, both falling). */
function leftOut(reserves) {
  const rows = [...reserves].sort(
    (a, b) =>
      (priced(b) ? b.supplied * b.priceUsd : 0) - (priced(a) ? a.supplied * a.priceUsd : 0) || b.supplied - a.supplied,
  );
  const side = (k) => rows.filter((r) => r[k] > 0 && !priced(r));
  return { supplied: side("supplied"), borrowed: side("borrowed") };
}
const reservesOf = (body) =>
  Array.isArray(body?.reserves) && body.reserves.every((r) => r && "priceUsd" in r) ? body.reserves : null;

// ── The page ────────────────────────────────────────────────────────────────
/** A figure of the market's head by its label: the value as shown, the words
 *  under it, and its tip (opened by a click on the value). */
async function figure(page, label) {
  const cell = page
    .locator("dl > div")
    .filter({ has: page.locator("dt", { hasText: label }) })
    .first();
  if ((await cell.count()) === 0) return null;
  const dd = cell.locator("dd").first();
  const value = ((await dd.innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
  const without = (await dd.locator("[data-total-unpriced]").allTextContents()).map((t) => t.trim());
  // A RevealTip opens on a click or a tap, never on hover; Escape shuts it.
  // While the inspector is armed a click on a traced value traces it and the
  // tip stays shut, and a click inside the hydration window is lost, so the
  // inspector is put down first and the click is tried up to three times.
  // `tipWhy` says what was seen where no tip opened.
  let tip = "";
  let tipWhy = "";
  const reveal = dd.locator("[data-reveal-tip]").first();
  if ((await reveal.count()) === 0) tipWhy = "no [data-reveal-tip] in the figure";
  else {
    const armed = (await page.locator(`${ARMED}:visible`).count()) > 0;
    if (armed) {
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
    }
    const bubble = reveal.locator('[role="tooltip"]').first();
    let tries = 0;
    for (; tries < 3 && !tip; tries++) {
      await reveal.click().catch(() => {});
      if (
        await bubble.waitFor({ state: "visible", timeout: 2000 }).then(
          () => true,
          () => false,
        )
      )
        tip = ((await bubble.innerText().catch(() => "")) ?? "").replace(/\s+/g, " ");
      else await page.waitForTimeout(500);
    }
    if (!tip)
      tipWhy = `${tries} clicks, aria-expanded ${await reveal.getAttribute("aria-expanded")}, inspector ${armed ? "armed at the start" : "not armed"}${(await page.locator(".prov-inspect-pop").count()) > 0 ? ", a receipt opened" : ""}`;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
  }
  return { value, without, tip, tipWhy };
}

/** The market's (i): its words, opened where they are not on the page. */
async function explainer(page) {
  const said = () => page.evaluate(() => document.body.textContent.replace(/\s+/g, " "));
  if (/is one Pool of/.test(await said())) return said();
  const open = page.locator('[data-anatomy~="R0"] button[aria-expanded="false"]').first();
  if ((await open.count()) > 0) {
    await open.click().catch(() => {});
    await page.waitForTimeout(400);
  }
  const text = await said();
  return /is one Pool of/.test(text) ? text : null;
}

/** Open `path`, answered with `body` where given; `{ page, body }`, the body
 *  the page was served. */
async function open(ctx, path, api, body) {
  const page = await ctx.newPage();
  if (body)
    await page.route(
      (url) => routeKey(url.toString()) === api,
      (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }),
    );
  const seen = body
    ? null
    : page.waitForResponse((r) => routeKey(r.url()) === api, { timeout: 120_000 }).catch(() => null);
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const res = seen ? await seen : null;
  const served = body ?? (res?.ok() ? await res.json().catch(() => null) : null);
  await page
    .locator("dt", { hasText: "Supplied" })
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => {});
  await page.waitForTimeout(1000);
  return { page, body: served };
}

/** Hold the head to what `reserves` leave out. `receipts`: also read the
 *  totals' receipts and the (i). */
async function holdHead(page, tag, reserves, { receipts = false } = {}) {
  const out = leftOut(reserves);
  const supplied = await figure(page, "Supplied");
  const borrowed = await figure(page, "Borrowed");
  const util = await figure(page, /^Utili[sz]ation/i);
  if (!check(`${tag}: the head draws Supplied and Borrowed`, supplied != null && borrowed != null)) return;
  const all = [...new Set([...out.supplied, ...out.borrowed])];
  const noneSupplied = reserves.every((r) => !(r.supplied > 0) || !priced(r)) && out.supplied.length > 0;
  const noneBorrowed = reserves.every((r) => !(r.borrowed > 0) || !priced(r)) && out.borrowed.length > 0;

  for (const [side, f, list, none] of [
    ["Supplied", supplied, out.supplied, noneSupplied],
    ["Borrowed", borrowed, out.borrowed, noneBorrowed],
  ]) {
    const want = list.length ? withoutWords(symbols(list)) : null;
    check(
      `${tag}: under ${side}, ${want ? `"${want}"` : "no line"}`,
      want ? f.without.length === 1 && f.without[0] === want : f.without.length === 0,
      f.without.join(" | ") || "no line",
    );
    if (none)
      check(
        `${tag}: ${side} with no priced reserve is "—", never $0`,
        /^—/.test(f.value) && !/\$0(?![.\d])/.test(f.value),
        f.value,
      );
    else check(`${tag}: ${side} states a dollar total`, /\$[\d,.]+/.test(f.value), f.value);
    if (list.length && !f.tip) skip(`${tag}: ${side}'s tip names each one`, `no tip opened: ${f.tipWhy}`);
    else if (list.length) check(`${tag}: ${side}'s tip names each one`, f.tip.includes(noPriceWords(list)), f.tip);
  }

  const alike = reserves.every((r) => priced(r) || r.supplied > 0 === r.borrowed > 0);
  if (noneSupplied || noneBorrowed || !alike) {
    check(`${tag}: utilisation is "—"`, util != null && /^—/.test(util.value), util?.value ?? "no utilisation figure");
    const why =
      noneSupplied || noneBorrowed
        ? "it needs a dollar total on both sides"
        : "a reserve with no usable oracle price is left out of one of the two totals and not the other";
    if (util && !util.tip) skip(`${tag}: utilisation's tip says why: ${why}`, `no tip opened: ${util.tipWhy}`);
    else
      check(
        `${tag}: utilisation's tip says why: ${why}`,
        (util?.tip ?? "").includes(`Not stated: ${why}.`),
        util?.tip ?? "no utilisation figure",
      );
  } else if (out.supplied.length) {
    check(
      `${tag}: utilisation stands, "${withoutWords(symbols(out.supplied))}" under it`,
      util != null && /%/.test(util.value) && util.without[0] === withoutWords(symbols(out.supplied)),
      `${util?.value} · ${util?.without.join(" | ")}`,
    );
  } else check(`${tag}: utilisation stands with no line`, util != null && util.without.length === 0, `${util?.value}`);

  if (!receipts) return;
  const info = await explainer(page);
  if (info == null) skip(`${tag}: the (i) names what the totals leave out`, "the (i) did not open");
  else
    check(
      `${tag}: the (i) ${all.length ? "names what the totals leave out" : "names nothing left out"}`,
      all.length ? info.includes(noPriceWords(all)) : !/dollar total leaves out/.test(info),
      all.length ? noPriceWords(all) : "",
    );
  if (noneSupplied) return;
  const head = page.locator('[data-anatomy~="R0"]').first();
  const receipt = await receiptIn(head, supplied.value.split(" ")[0]);
  if (receipt == null) skip(`${tag}: the Supplied receipt`, "the receipt did not open");
  else {
    const over = out.supplied.length ? "Σ over each reserve with an oracle price" : "Σ over every reserve on the Pool";
    check(
      `${tag}: the Supplied receipt says "${over}"`,
      receipt.includes(over),
      receipt.slice(0, 160).replace(/\s+/g, " "),
    );
    if (out.supplied.length)
      check(`${tag}: the Supplied receipt names each one left out`, receipt.includes(noPriceWords(out.supplied)));
  }
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1800 } });

// ── §1 — each page against the read it was served ───────────────────────────
let core = SAVED;
for (const [name, path, api] of PAGES) {
  const { page, body } = await open(ctx, path, api, SAVED);
  // Core reads a receipt, which arms the inspector and saves the choice for
  // the context: each page says how it arrived.
  const arrived = await page.evaluate(() => localStorage.getItem("rails-prov-inspector"));
  console.log(
    `· ${name}: the inspector ${(await page.locator(`${ARMED}:visible`).count()) > 0 ? "armed" : "not armed"} on arrival (saved choice ${arrived ?? "none"})`,
  );
  const reserves = reservesOf(body);
  if (!reserves) skip(`${name}: the totals against the market read`, "no market read with reserves");
  else {
    if (name === "Aave V3 Core") {
      core = body;
      // SHOT=<file.png>: the Core head as drawn, for a reader to look at.
      if (process.env.SHOT)
        await page
          .locator('[data-anatomy~="R0"]')
          .first()
          .screenshot({ path: process.env.SHOT })
          .catch((e) => console.log(`· no picture: ${e.message.split("\n")[0]}`));
    }
    console.log(
      `· ${name}: ${reserves.length} reserves, left out ${JSON.stringify(Object.values(leftOut(reserves)).map(symbols))}`,
    );
    await holdHead(page, name, reserves, { receipts: name === "Aave V3 Core" });
  }
  await page.close();
}

// ── §2 — the Core page with prices taken away ───────────────────────────────
const reserves = reservesOf(core);
if (!reserves) skip("§2 the Core page with prices taken away", "no Core market read to change");
else {
  const without = (symbols) => {
    const body = structuredClone(core);
    for (const r of body.reserves)
      if (symbols.includes(r.symbol)) Object.assign(r, { priceUsd: null, noPrice: "zero" });
    return body;
  };
  const both = reserves.filter((r) => priced(r) && r.supplied > 0 && r.borrowed > 0).map((r) => r.symbol);
  const supplyOnly = reserves.filter((r) => priced(r) && r.supplied > 0 && !(r.borrowed > 0)).map((r) => r.symbol);
  const cases = [
    ["2. one reserve supplied and borrowed", both.slice(0, 1), both.length >= 1],
    ["3. one reserve supplied, not borrowed", supplyOnly.slice(0, 1), supplyOnly.length >= 1],
    ["4a. three reserves", both.concat(supplyOnly).slice(0, 3), both.length + supplyOnly.length >= 3],
    ["4b. four reserves", both.concat(supplyOnly).slice(0, 4), both.length + supplyOnly.length >= 4],
    ["5. every reserve", reserves.map((r) => r.symbol), true],
  ];
  for (const [label, symbols, possible] of cases) {
    if (CASES && !CASES.has(label.split(".")[0])) continue;
    if (!possible) {
      skip(`Core, ${label} unpriced`, "the market read has no such reserves");
      continue;
    }
    const body = without(symbols);
    const { page } = await open(ctx, PAGES[0][1], PAGES[0][2], body);
    await holdHead(
      page,
      `Core, ${label} unpriced (${symbols.length > 4 ? `${symbols.length} reserves` : symbols.join(", ")})`,
      body.reserves,
    );
    await page.close();
  }
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed${notChecked ? `, ${notChecked} not checked` : ""}`);
process.exit(failed ? 1 : passed === 0 || notChecked ? 2 : 0);
