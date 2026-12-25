#!/usr/bin/env node
// A market's dollar totals and the reserves they leave out, on the Aave V3 and
// SparkLend market pages (wt/market-total, c78b84727; lib/shared/left-out.ts).
// A reserve with no usable oracle price is left out of a dollar total, and the
// line under the total names it (`[data-total-unpriced]`).
//
// §1 reads each page as served: where every reserve is priced no line stands;
// where one does, it names what it leaves out in the house form.
// §2 answers the Core market's read with its own body, changed: one reserve's
// price taken away, then another's, then four, then all. The page's first read
// is the body (one /api read); the changed answers come from it, so §2 costs
// no further read of the market. SAVED=<file> answers from a saved body
// instead and makes no read of the market at all.
//
// Usage: BASE=http://localhost:3000 node scripts/verify/verify-market-totals.mjs
import { readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";

const PAGES = [
  ["Aave V3 Core", "/ethereum/aave-v3/markets?market=core", "/api/chain/aave-v3/market"],
  ["Aave V3 Prime", "/ethereum/aave-v3/markets?market=prime", "/api/chain/aave-v3/market?market=prime"],
  ["Aave V3 EtherFi", "/ethereum/aave-v3/markets?market=etherfi", "/api/chain/aave-v3/market?market=etherfi"],
  ["SparkLend", "/ethereum/spark/markets", "/api/chain/spark/market"],
];
const UNPRICED = "[data-total-unpriced]";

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

/** The route's path and query, for matching a request. */
const routeKey = (url) => {
  const u = new URL(url, "http://x");
  return u.pathname + (u.searchParams.get("market") ? `?market=${u.searchParams.get("market")}` : "");
};

/** A figure in the market's head, found by its label: its text and tip. */
const figure = (page, label) =>
  page.evaluate((label) => {
    const own = (el) =>
      [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join("")
        .trim();
    const at = [...document.querySelectorAll("body *")].find((el) => own(el).toLowerCase() === label.toLowerCase());
    if (!at) return null;
    let box = at;
    while (box.parentElement && box.textContent.trim().length <= label.length + 1) box = box.parentElement;
    return {
      text: box.textContent.replace(/\s+/g, " ").trim(),
      tip: box.getAttribute("title") ?? box.querySelector("[title]")?.getAttribute("title") ?? "",
      without: [...box.querySelectorAll("[data-total-unpriced]")].map((e) => e.textContent.trim()),
    };
  }, label);
const UTIL = async (page) => (await figure(page, "Utilization")) ?? (await figure(page, "Utilisation"));

/** The reserves array of a market body: the list of rows with a price. */
const reservesOf = (body) => {
  const list = body?.reserves ?? body?.market?.reserves ?? body?.data?.reserves;
  return Array.isArray(list) && list.every((r) => r && "priceUsd" in r) ? list : null;
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1800 } });

// ── §1 — each page as served ────────────────────────────────────────────────
let coreBody = process.env.SAVED ? JSON.parse(readFileSync(process.env.SAVED, "utf8")) : null;
for (const [name, path, api] of PAGES) {
  const page = await ctx.newPage();
  const seen = page.waitForResponse((r) => routeKey(r.url()) === api, { timeout: 120_000 }).catch(() => null);
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 120_000 });
  const res = await seen;
  const body = res?.ok() ? await res.json().catch(() => null) : null;
  if (name === "Aave V3 Core" && !coreBody) coreBody = body;
  await page
    .locator("text=Supplied")
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => {});
  const reserves = reservesOf(body);
  if (!reserves) {
    skip(
      `${name}: the totals name what they leave out`,
      res ? `the market read gave no reserves (${res.status()})` : "no market read",
    );
    await page.close();
    continue;
  }
  const unpriced = reserves
    .filter((r) => r.priceUsd == null && (r.supplied > 0 || r.borrowed > 0))
    .map((r) => r.symbol);
  const lines = await page.locator(UNPRICED).allTextContents();
  if (unpriced.length === 0)
    check(
      `${name}: every reserve priced, and no total says what it leaves out`,
      lines.length === 0 && !/No usable oracle price/.test(await page.innerText("body")),
      lines.join(" | "),
    );
  else
    check(
      `${name}: ${unpriced.length} reserve(s) without a price, and the line names them`,
      lines.length > 0 &&
        lines.every((l) => /^without /.test(l)) &&
        unpriced.slice(0, 2).every((s) => lines.join(" ").includes(s)),
      `${unpriced.join(", ")} · ${lines.join(" | ")}`,
    );
  await page.close();
}

// ── §2 — the Core market with its prices taken away ────────────────────────
const core = reservesOf(coreBody);
if (!core) {
  skip("§2 the Core market's changed answers", "no Core body to change");
} else {
  /** The Core page over `body`, its head's figures read. */
  const over = async (body) => {
    const page = await ctx.newPage();
    await page.route(
      (url) => routeKey(url.toString()) === "/api/chain/aave-v3/market",
      (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }),
    );
    await page.goto(`${BASE}/ethereum/aave-v3/markets?market=core`, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });
    await page
      .locator("text=Supplied")
      .first()
      .waitFor({ timeout: 60_000 })
      .catch(() => {});
    await page.waitForTimeout(1500);
    const said = {
      supplied: await figure(page, "Supplied"),
      borrowed: await figure(page, "Borrowed"),
      util: await UTIL(page),
      lines: await page.locator(UNPRICED).allTextContents(),
    };
    await page.close();
    return said;
  };
  const priced = core.filter((r) => r.priceUsd != null);
  const both = priced.filter((r) => r.supplied > 0 && r.borrowed > 0);
  const supplyOnly = priced.filter((r) => r.supplied > 0 && !(r.borrowed > 0));
  const without = (symbols) => {
    const body = structuredClone(coreBody);
    for (const r of reservesOf(body)) if (symbols.includes(r.symbol)) r.priceUsd = null;
    return body;
  };
  const money = (f) => /\$[\d,.]+/.test(f?.text ?? "");

  if (both.length === 0) skip("2. a reserve supplied and borrowed, unpriced", "none in the body");
  else {
    const x = both[0].symbol;
    const s = await over(without([x]));
    check(
      `2. ${x} unpriced, supplied and borrowed: "without ${x}" under Supplied, Borrowed and utilisation`,
      [s.supplied, s.borrowed, s.util].every((f) => f?.without.some((w) => w.includes(x))),
      JSON.stringify({ supplied: s.supplied?.without, borrowed: s.borrowed?.without, util: s.util?.without }),
    );
    check(
      `2. both dollar totals still stand`,
      money(s.supplied) && money(s.borrowed),
      `${s.supplied?.text} · ${s.borrowed?.text}`,
    );
  }

  if (supplyOnly.length === 0) skip("3. a reserve supplied and not borrowed, unpriced", "none in the body");
  else {
    const x = supplyOnly[0].symbol;
    const s = await over(without([x]));
    check(
      `3. ${x} unpriced, supplied only: "without ${x}" under Supplied alone`,
      s.supplied?.without.some((w) => w.includes(x)) && !s.borrowed?.without.length,
      JSON.stringify({ supplied: s.supplied?.without, borrowed: s.borrowed?.without }),
    );
    check(
      "3. utilisation is a dash, and its tip says why",
      /—/.test(s.util?.text ?? "") && /left out of one of the two totals and not the other/.test(s.util?.tip ?? ""),
      `${s.util?.text} · ${s.util?.tip}`,
    );
  }

  const held = priced.filter((r) => r.supplied > 0).map((r) => r.symbol);
  if (held.length < 4) skip("4. four names unpriced", `${held.length} reserve(s) hold a supply`);
  else {
    const four = held.slice(0, 4);
    const s = await over(without(four));
    const line = s.supplied?.without.join(" ") ?? "";
    check(
      `4. four unpriced: "without A, B and 2 more"`,
      new RegExp(`without ${four[0]}, ${four[1]} and 2 more`).test(line),
      line,
    );
    const three = await over(without(held.slice(0, 3)));
    const line3 = three.supplied?.without.join(" ") ?? "";
    check(
      `4. three unpriced: each named`,
      new RegExp(`without ${held[0]}, ${held[1]} and ${held[2]}`).test(line3),
      line3,
    );
  }

  const none = await over(without(core.map((r) => r.symbol)));
  check(
    "5. no reserve priced: Supplied and Borrowed are a dash, never $0",
    /—/.test(none.supplied?.text ?? "") &&
      /—/.test(none.borrowed?.text ?? "") &&
      !/\$0(?![.\d])/.test(`${none.supplied?.text} ${none.borrowed?.text}`),
    `${none.supplied?.text} · ${none.borrowed?.text}`,
  );
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed${notChecked ? `, ${notChecked} not checked` : ""}`);
process.exit(failed ? 1 : passed === 0 ? 2 : notChecked ? 2 : 0);
