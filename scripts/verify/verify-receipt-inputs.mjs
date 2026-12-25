// Every receipt with a formula lists the inputs the formula names, on the
// sample pages of the Ethereum families: their positions, and one asset page.
// ----------------------------------------------------------------------------
// The rule is lib/shared/prov-untraced.ts, the one the receipt runs in
// development. The pages are the `?fixture=` ones, so nothing is read live: a
// request to another origin, or to /api/ without a fixture, is not sent. A
// figure that needs such a read is not drawn and is not checked here, and nor
// is an event past the first ROWS on a page. A figure with no receipt scope has
// no receipt to open, and is not read.
//
// No receipt drawn on a page, with or without a formula, holds "[object", "undefined" or "NaN".
//
// An input counts as listed where it states a value, and a receipt that lists
// none is short of every one. A receipt that states a rule in the formula's place
// falls short where it lists an input with no value.
//
// scripts/verify/fixtures/receipt-inputs-known.json holds the receipts known to
// fall short, by page, each figure in a formula or a rule as "#". A receipt that falls short and is
// not in it fails, and so does an entry no receipt needs any more, so the list
// only gets shorter. Its "polaris (frozen)" entries are a record alone: Polaris
// stays as it is (decision 0074), and no page here is one of its.
//
//   BASE=http://localhost:3000 node scripts/verify/verify-receipt-inputs.mjs
//   PAGES=morpho,fluid …      these pages, no others (run-all.mjs runs it in parts)
//   PRINT=1 …                 print the entries the pages need, as JSON

import { readFileSync, readdirSync } from "node:fs";
import { tsImport } from "tsx/esm/api";
import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import {
  ungroupBesidePane,
  figureTabKeys,
  openFigureTab,
  openPaneTab,
  selectRow,
  PANE_ROW,
} from "./lib/event-pane.mjs";
import { brokenTexts } from "../lib/broken-text.mjs";
import { GROUP_PILL } from "./lib/group-rows.mjs";

const { untracedInputs } = await tsImport("../../lib/shared/prov-untraced.ts", import.meta.url);

const ROWS = 30;
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const held = (dir, name) => json(`../fixtures/${dir}/${name}.json`);

/** A position page's address: the family's path, then the fixture's fields. */
const at = (family, keys, name = "sample", { dir = `${family}-position-page`, path = family, query } = {}) => {
  const f = held(dir, name);
  const where = typeof path === "function" ? path(f) : path;
  const id = keys.map((k) => String(f[k]).toLowerCase()).join("/");
  return `/ethereum/${where}/${id}?fixture=${name}${query ? query(f) : ""}`;
};
const trove = (name) => {
  const f = held("liquity-v2-trove-page", name);
  return `/ethereum/liquity-v2/trove/${f.collateralType}/${f.troveId}?fixture=${name}`;
};
const fork = (family) => {
  const f = held("liquity-fork-trove-page", `${family}-sample`);
  return `/ethereum/${family}/${f.collateralType}/${f.troveId}?fixture=sample`;
};
/** A CoW trade of a saved settlement (lib/cow/page-fixture.ts), by its block and log. */
const cowTrade = (block, log) => {
  const dir = new URL("../fixtures/cow-settlement/", import.meta.url);
  const s = readdirSync(dir)
    .map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")))
    .find((x) => x.blockNumber === block);
  return `/ethereum/cow/${s.trades.find((t) => t.logIndex === log).owner}/event/${block}-0-${log}?fixture=sample`;
};
const market = { query: (f) => `&market=${f.market}` };

const PAGES = {
  "liquity-v2": trove("runs"),
  "liquity-v2-redeemed": trove("redeemed"),
  "liquity-v1": at("liquity-v1", ["wallet"], "sample", { dir: "liquity-v1-trove-page" }),
  asymmetry: fork("asymmetry"),
  ebisu: fork("ebisu"),
  "aave-v3": at("aave-v3", ["wallet"], "sample", market),
  "aave-v3-closed": at("aave-v3", ["wallet"], "closed", market),
  "aave-v3-asset": at("aave-v3/assets", ["token"], "sample", { dir: "asset-page" }),
  "aave-v4": at("aave-v4", ["wallet"], "sample", { path: "aave-v4/spoke/main" }),
  spark: at("spark", ["wallet"]),
  morpho: at("morpho", ["positionId"]),
  "morpho-supply": at("morpho", ["positionId"], "supply"),
  "lido-lend": at("lido-lend", ["positionId"]),
  "lido-lend-vault": at("lido-lend", ["positionId"], "vault"),
  "lido-lend-closed": at("lido-lend", ["positionId"], "closed"),
  makerdao: at("makerdao", ["vault"]),
  fluid: at("fluid", ["nft"]),
  fx: at("fx", ["slug"]),
  "compound-v3": at("compound-v3", ["wallet"], "sample", { path: "compound-v3/usdc" }),
  "compound-v3-closed": at("compound-v3", ["wallet"], "closed", { path: "compound-v3/usdc" }),
  "compound-v2": at("compound-v2", ["wallet"]),
  moonwell: at("moonwell", ["wallet"]),
  alchemix: at("alchemix", ["lineKey", "tokenId"]),
  frankencoin: at("frankencoin", ["contract"]),
  "frankencoin-closed": at("frankencoin", ["contract"], "closed"),
  dolomite: at("dolomite", ["owner", "accountNumber"]),
  llamalend: at("llamalend", ["user"], "sample", { path: (f) => `llamalend/${f.controller}` }),
  sky: at("sky-savings", ["holder"]),
  lido: `/ethereum/lido/${held("lido-history", "sample").address}?fixture=sample`,
  "ipor-vaults": "/ethereum/ipor-fusion/vaults?fixture=sample",
  "ipor-vault": "/ethereum/ipor-fusion/vaults/0xc825779c89120eeef746c51130b362478e181d39?fixture=sample",
  "ipor-vault-remainder": "/ethereum/ipor-fusion/vaults/0x0f123fa8ee886ebdb9dcd28daa642e77bd6448c5?fixture=sample",
  "liquity-v2-redeemer": `/ethereum/liquity-v2/redeemer/${held("liquity-v2-redeemer", "sample").address}?fixture=sample`,
  "cow-event": cowTrade(13796830, 38),
  "cow-event-no-fee": cowTrade(16807176, 31),
  "cow-swaps": "/ethereum/aave-v3/cow-swaps?figure=surplus&fixture=sample",
  "cow-swaps-fees": "/ethereum/aave-v4/cow-swaps?figure=fees&fixture=sample",
  "cow-swaps-no-price": "/ethereum/aave-v3/cow-swaps?figure=unpriced&fixture=sample",
  "lido-event": `/ethereum/lido/${held("lido-history", "sample").address}/event/wsteth-23900000-41-210?fixture=sample`,
};

/** The receipts drawn now, each read off the figure's React props: a formula and its input rows; a
 *  rule and the input rows it lists; or, on a figure that prints "—" and has neither a formula nor a
 *  rule, its summary, which says why. */
const drawn = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-prov-covered]")].flatMap((el) => {
      const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
      for (let f = key && el[key], i = 0; f && i < 12; f = f.return, i++) {
        const info = f.memoizedProps?.info;
        if (info?.kind && typeof info === "object")
          return info.formula || (info.rule && info.inputs?.length)
            ? [
                {
                  ...(info.formula ? { formula: info.formula } : { rule: info.rule }),
                  summary: info.summary,
                  rows: (info.inputs ?? []).map((x) => ({ label: x.label, value: x.value || "—" })),
                },
              ]
            : !info.rule && el.textContent.trim().split(/\s/)[0] === "—"
              ? [{ none: true, summary: (info.summary ?? "").trim() }]
              : [];
      }
      return [];
    }),
  );
/** Every receipt drawn now, whole, and the figure it stands on. */
const receipts = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-prov-covered]")].flatMap((el) => {
      const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
      for (let f = key && el[key], i = 0; f && i < 12; f = f.return, i++) {
        const info = f.memoizedProps?.info;
        if (info?.kind && typeof info === "object")
          return [
            {
              figure: el.textContent.trim(),
              // JSON turns NaN into null.
              ...JSON.parse(JSON.stringify(info, (_, v) => (Number.isNaN(v) ? "NaN" : v))),
            },
          ];
      }
      return [];
    }),
  );
/** Wait for the pane to draw the event the list has selected, and for its receipts to stop
 *  arriving: a read taken sooner misses some and says nothing about them. */
async function settled(page) {
  await page
    .waitForFunction(
      () => {
        const id = document.querySelector("[data-pane-selected]")?.closest("[data-event-id]")?.dataset.eventId;
        const body = [...document.querySelectorAll("[data-event-pane] [data-pane-body]")];
        return !id || body.some((b) => b.getAttribute("data-prov-scope") === id);
      },
      null,
      { timeout: 5000 },
    )
    .catch(() => {});
  let was = -1;
  for (let i = 0, same = 0; i < 40 && same < 3; i++) {
    const n = await page.locator("[data-prov-covered]").count();
    same = n === was ? same + 1 : 0;
    was = n;
    await page.waitForTimeout(100);
  }
}
/** A receipt's entry: its formula or its rule, each figure in it as "#". */
const entryOf = (formula) => formula.replace(/\d[\d,.]*/g, "#");

const known = json("./fixtures/receipt-inputs-known.json");
const only = (process.env.PAGES ?? "").split(",").filter(Boolean);
const unknown = only.filter((o) => !(o in PAGES));
if (unknown.length) {
  console.log(`1 FAILED: no page is named ${unknown.join(", ")}`);
  process.exit(1);
}
const names = Object.keys(PAGES).filter((n) => !only.length || only.includes(n));

let checks = 0;
let failed = 0;
const fail = (line) => {
  failed++;
  console.log(`  ✗ ${line}`);
};
const needed = {};

const browser = await chromium.launch();
for (const name of names) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ungroupBesidePane(context);
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    const live =
      u.origin !== new URL(BASE).origin || (u.pathname.startsWith("/api/") && !u.searchParams.get("fixture"));
    return live ? route.abort() : route.fallback();
  });
  const page = await context.newPage();
  const seen = new Map();
  const none = new Set();
  const broken = new Set();
  const read = async () => {
    await settled(page);
    for (const r of await receipts(page)) for (const s of brokenTexts(r)) broken.add(s);
    for (const r of await drawn(page)) {
      if (r.none) none.add(r.summary);
      else seen.set(`${r.formula ?? r.rule}|${r.summary}`, r);
    }
  };
  try {
    await page.goto(BASE + PAGES[name], { waitUntil: "load", timeout: 180_000 });
    await page.waitForTimeout(3000);
    await read();
    // Each folder's sums, then its members.
    for (let i = 0; i < 3 && (await page.locator(GROUP_PILL).count()); i++) {
      await page
        .locator(GROUP_PILL)
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
      await page.waitForTimeout(500);
    }
    await read();
    const ids = await page.evaluate(
      (sel) =>
        [...document.querySelectorAll("[data-event-id]")]
          .filter((el) => el.querySelector(sel))
          .map((el) => el.getAttribute("data-event-id")),
      PANE_ROW,
    );
    if (ids.length) await openPaneTab(page, "figures", { timeout: 20_000 });
    for (const id of ids.slice(0, ROWS)) {
      if (!(await selectRow(page, id, { timeout: 10_000 }))) {
        fail(`${name}: the event ${id} would not select, so its receipts were not read`);
        continue;
      }
      await read();
      for (const tab of await figureTabKeys(page)) {
        await openFigureTab(page, tab);
        await read();
      }
    }
    if (ids.length && (await openPaneTab(page, "chart", { timeout: 5000 }))) await read();
    // Last, since what these open can stand over the list.
    for (const more of (await page.locator("main [aria-expanded=false]").all()).slice(0, 40))
      await more.click({ timeout: 500 }).catch(() => {});
    await read();
    // A list with no pane holds each card's figures behind the card's tab.
    if (!ids.length) {
      for (const card of await page.locator("[data-event-id] [data-row-control][aria-expanded=false]").all())
        await card.click({ timeout: 1000 }).catch(() => {});
      for (const tab of await page.locator("[data-event-id] [role=tab]", { hasText: "Figures" }).all())
        await tab.click({ timeout: 1000 }).catch(() => {});
      await read();
    }
  } catch (e) {
    fail(`${name}: ${e.message.split("\n")[0]}`);
  }
  await context.close();

  // The block and the transaction are the receipt's coordinates, not operands.
  const short = new Map();
  for (const r of seen.values()) {
    const rows = r.rows.filter((x) => !["block", "tx"].includes(x.label.toLowerCase()));
    const missing = r.formula
      ? untracedInputs(
          r.formula,
          // A receipt that lists none is short of every one; the audit alone passes it.
          rows.length ? rows : [{ label: "\u0000" }],
        )
      : rows.filter((x) => x.value === "—").map((x) => x.label);
    if (missing.length) short.set(entryOf(r.formula ?? r.rule), { missing, summary: r.summary });
  }
  checks += seen.size;
  needed[name] = [...short.keys()].sort();
  const listed = new Set(known[name] ?? []);
  console.log(
    `${name}: ${seen.size} receipts with a formula or a rule over inputs, ${short.size} of them short of an input, ${none.size} "—" figures with no formula`,
  );
  for (const s of broken) fail(`${name}: a receipt's ${s}`);
  if (none.has("")) fail(`${name}: a "—" figure has neither a formula nor a reason`);
  if (process.env.PRINT) for (const s of none) console.log(`  — ${s}`);
  if (!seen.size) fail(`${name}: no receipt with a formula or a rule over inputs was drawn`);
  for (const [entry, { missing, summary }] of short)
    if (!listed.has(entry))
      fail(`${name}: "${entry}" is short of ${missing.join(", ")}: no input states it (${summary})`);
  for (const entry of listed)
    if (!short.has(entry)) fail(`${name}: "${entry}" is listed as known and no receipt needs it`);
}
await browser.close();

if (!checks) fail("no receipt was read");
if (process.env.PRINT) console.log(JSON.stringify(needed, null, 2));
console.log(failed ? `${failed} FAILED of ${checks} receipts` : `ALL CHECKS GREEN: ${checks} receipts`);
process.exit(failed ? 1 : 0);
