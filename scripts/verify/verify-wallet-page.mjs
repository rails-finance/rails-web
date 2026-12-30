// Browser check of the wallet page in one protocol (W1, W3) on its samples:
//   1. each protocol's page draws every position it holds, as table rows or
//      cards, each row opening its position, with the count in the heading,
//      and fits a phone and a desktop;
//   2. the address's panel lists every protocol, the page's own ticked;
//   3. a link naming no protocol, or one the page does not draw, takes the
//      name of the one it opens;
//   4. a wallet with no protocol says what Rails found, or which reads failed.
//
// 23 page views, 24 page renders with the press on Try again. The samples read
// no chain and no server: any /api/ request is stopped and fails the run.
//   BASE=http://localhost:3000 node scripts/verify/verify-wallet-page.mjs

import { readFileSync } from "node:fs";
import { chromium } from "./lib/browser.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const sample = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/wallet-page/${name}.json`, import.meta.url), "utf8"));
const WALLET = sample("protocols").address;
const url = (query) => `${BASE}/wallet/${WALLET}?${query}`;

let failures = 0;
const check = (ok, msg) => {
  console.log(`  ${ok ? "ok" : "FAIL"}: ${msg}`);
  if (!ok) failures++;
};

const browser = await chromium.launch();
const asked = [];
async function open(query, ready) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", (r) => {
    asked.push(new URL(r.request().url()).pathname);
    return r.abort();
  });
  await page.goto(url(query), { waitUntil: "load" });
  await page.waitForSelector(ready, { timeout: 60_000 }).catch(() => {});
  return { page, errors };
}
/** How far the page runs past its window. */
const over = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const protocols = ["protocols", "troves"].flatMap((name) => {
  const { read } = sample(name);
  return read.held.map(({ slug }) => ({
    name,
    slug,
    held: read.positions.filter((p) => p.family === slug).map((p) => p.positionId),
  }));
});

for (const { name, slug, held } of protocols) {
  console.log(`[${slug}: ${held.length} positions]`);
  const { page, errors } = await open(`fixture=${name}&protocol=${slug}`, "[data-wallet-position]");
  const drawn = await page.locator("[data-wallet-position]").evaluateAll((rows) =>
    rows.map((r) => ({
      id: r.dataset.walletPosition,
      href: (r.matches("a") ? r : (r.querySelector("a[data-row-link]") ?? r.querySelector("a")))?.getAttribute("href"),
    })),
  );
  check(
    drawn
      .map((d) => d.id)
      .sort()
      .join() === [...held].sort().join(),
    `every position is drawn once (${drawn.length} of ${held.length})`,
  );
  const astray = drawn.filter((d) => !d.href?.startsWith("/ethereum/"));
  check(astray.length === 0, `each opens its position's page (${astray.length} do not)`);
  const count = Number(await page.locator("h1[data-wallet-count]").getAttribute("data-wallet-count"));
  check(count === held.length, `the heading counts ${count}`);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const by = await over(page);
    check(by <= 0, `it fits ${width}px (${by}px over)`);
  }
  check(errors.length === 0, `no error is thrown${errors.length ? `: ${errors[0]}` : ""}`);
  await page.close();
}

const { held } = sample("protocols").read;
for (const [says, query] of [
  ["a link naming no protocol", "fixture=protocols"],
  ["a link naming one the page does not draw", "fixture=protocols&protocol=bogus"],
]) {
  console.log(`[${says}]`);
  const { page } = await open(query, "[data-wallet-position]");
  await page
    .waitForFunction((slug) => new URLSearchParams(location.search).get("protocol") === slug, held[0].slug, {
      timeout: 5000,
    })
    .catch(() => {});
  const named = new URL(page.url()).searchParams.get("protocol");
  check(named === held[0].slug, `the address names ${named}`);
  if (query === "fixture=protocols") {
    await page.locator("[data-wallet-address-trigger]").click();
    await page.waitForSelector("[data-address-panel]", { timeout: 5000 }).catch(() => {});
    const rows = page.locator("[data-address-panel] [data-wallet-protocol-row]");
    check((await rows.count()) === held.length, `the panel lists ${await rows.count()} of ${held.length} protocols`);
    const current = page.locator('[data-address-panel] [data-wallet-protocol-row][aria-current="page"]');
    check((await current.count()) === 1, `one row is the page's (${await current.count()})`);
  }
  await page.close();
}

for (const [name, found, says] of [
  ["liquidity", "liquidity", /^Rails found liquidity positions for this wallet and no others\.$/],
  ["trades", "trades", /^Rails found CoW Protocol trades for this wallet and no positions\.$/],
  [
    "liquidity-and-trades",
    "liquidity trades",
    /^Rails found liquidity positions and CoW Protocol trades .* no other positions\.$/,
  ],
  ["pendle", "pendle", /^Rails found Pendle positions for this wallet and no others\.$/],
  ["read-failed", "unread", /could not be read\..*Try again/s],
]) {
  console.log(`[${name}]`);
  const { page, errors } = await open(`fixture=${name}`, "[data-wallet-found]");
  const line = page.locator("[data-wallet-found]");
  const text = (await line.count()) === 1 ? (await line.innerText()).trim() : `${await line.count()} lines`;
  check((await line.getAttribute("data-wallet-found").catch(() => null)) === found && says.test(text), text);
  check((await page.locator("[data-wallet-not-read]").count()) === 0, "every explorer is read");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForTimeout(300);
  const by = await over(page);
  check(by <= 0, `it fits 390px (${by}px over)`);
  if (found === "unread") {
    // The refresh is the page's request to the router, answered in full.
    const again = page
      .waitForResponse(
        (r) => {
          const h = r.request().headers();
          return h.rsc === "1" && !h["next-router-prefetch"] && r.url().includes("/wallet/");
        },
        { timeout: 30_000 },
      )
      .then((r) => r.finished().then(() => r.ok()))
      .catch(() => false);
    await line.getByRole("button").click();
    check(await again, "Try again reads the page again");
    const back = line.filter({ hasText: "could not be read" }).getByRole("button", { name: "Try again" });
    const returned = await back.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    check(returned, "the line returns with its button");
  }
  check(errors.length === 0, `no error is thrown${errors.length ? `: ${errors[0]}` : ""}`);
  await page.close();
}

check(asked.length === 0, `no /api/ request was made (${asked.length}${asked.length ? `: ${asked[0]}` : ""})`);
await browser.close();
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL CHECKS PASSED");
process.exitCode = failures ? 1 : 0;
