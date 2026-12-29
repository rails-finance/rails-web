// Polaris — the markets page read live under its own skeleton, and the small
// chrome: market facet glyphs, the liquidation header's Claimable leg, the
// docs deep-links in every learn-more modal, the ENS sentence, the sort label.
// ---------------------------------------------------------------------------
// Scaffold of verify-polaris-listing-ratio.mjs. Checks:
//
//   1. /sepolia/polaris/markets: the response carries data-skel-section=
//      "page-table"; the stamp names a block within 20 of the board's own
//      blockNumber fetched in the same second (a live read); and the module
//      declares `dynamic = "force-dynamic"` with no `revalidate` (dev renders
//      an ISR page fresh on every request, so the block gap alone cannot tell
//      the two apart — the declaration is the proof).
//   2. markets/loading.tsx exists and draws the heading and mounts one SkeletonBlock,
//      page-table (a node fs check — a loading state cannot be caught
//      reliably in the browser).
//   3. Listing: the Market facet's two options each carry the stable's glyph
//      (<img alt="USDp"> / <img alt="GOLDp">), read in the set pill's editor;
//      picking USDp in the Filters sheet still writes ?market=usdp (the codec
//      is untouched).
//   4. The liquidation's head reads "Liquidated" and one clause, the collSurplus
//      at four places with the word its claim gives it (rails-ops decision
//      0045): "surplus" where the claim has not been read, on the saved
//      liquidated sample; "claimable" or "claimed" on usdp/175 and usdp/166,
//      live. The seizure's figures stay off the head, and a CDP that was never
//      liquidated carries no such clause.
//      The zero-surplus branch is proven on the model: a node child feeds
//      polarisLiquidationDeltas a row with collSurplus "0" and gets two legs,
//      and one with "0.5" gets the third, neutral, off the spine.
//   5. Every Polaris learn-more modal lists ≥ 2 links, all on
//      docs.polaris.finance and none the testnet app: the Lifetime flows' and a
//      liquidation row's on the liquidated sample; the markets page's two
//      inline "?", live. Live, each link answers 200 to a fetch from this
//      script with its #anchor an element id in the served HTML.
//   6. /sepolia/polaris/info says ENS names resolve on Ethereum mainnet.
//   7. The bare listing's sort reads "Recent activity", and so does Liquity
//      V2's, the one cross-explorer check that proves the sweep. The resting
//      sort draws its arrow alone (ui-jobs 801), so the words are its
//      accessible name ("Sort: Recent activity, descending").
//
// THE EXPECTED VALUES ARE RESTATED HERE, never imported and never read off the
// page: the head's figure is x.toFixed(4), and collSurplus comes from the
// sample's raw row, or from /api/polaris/timeline fetched by this script. The
// live liquidations are immutable rows; the board block is read at run time.
//
// Run:  BASE=http://localhost:3000 node scripts/verify/verify-polaris-chrome.mjs
//       PARTS=fixtures  the samples and the model; PARTS=live  the live checks

import { chromium } from "./lib/browser.mjs";
import { hostFetch } from "./lib/host.mjs";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { setFilterViaSheet } from "./lib/listing-toolbar.mjs";
import { anchorPresent } from "./lib/docs-anchor.mjs";
import { openPaneTab, openStanding, paneBody, rowById, STANDING } from "./lib/event-pane.mjs";
import { figuresOf, inPart, openSample, polarisSample, sampleContext, wad } from "./lib/polaris-samples.mjs";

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

/** The head's claimable surplus: four places, as the Liquity heads state it
 *  (components/protocol/polaris/polaris-event-header.tsx), restated. */
const surplusFig = (n) => Number(n).toFixed(4);
const DOCS_HOST = "docs.polaris.finance";
const APP_URL = "https://testnet.polaris.finance";

console.log("Polaris — the live markets page, its skeleton, and the small chrome\n");
console.log(`BASE ${BASE}\n`);

if (inPart("live")) {
  // ── 1. the markets page reads live ─────────────────────────────────────────
  {
    // The route's answer is kept at the edge for up to 40 minutes
    // (CHAIN_MARKET_CACHE_CONTROL); a query of its own gets a new read.
    const [board, html] = await Promise.all([
      api(`/api/chain/polaris/markets?deployment=sepolia-2026-08&fresh=${Date.now()}`),
      hostFetch(`${BASE}/sepolia/polaris/markets`).then((r) => r.text()),
    ]);
    check(
      '1a. the markets page carries data-skel-section="page-table"',
      html.includes('data-skel-section="page-table"'),
    );
    // The heading's block (sub-page-header.tsx), 0 where it prints none.
    const stamp = /<a\b[^>]*data-block-ref[^>]*>/.exec(html)?.[0] ?? "";
    const stampBlock = Number(/etherscan\.io\/block\/(\d+)/.exec(stamp)?.[1] ?? 0);
    const gap = Math.abs(stampBlock - Number(board.blockNumber));
    check(
      "1b. the stamp names a block within 20 of the board read in the same second",
      Number.isFinite(stampBlock) && stampBlock > 0 && gap <= 20,
      `stamp ${stampBlock} vs board ${board.blockNumber} (gap ${Number.isFinite(gap) ? gap : "n/a"})`,
    );
    const pageSrc = readFileSync(path.join(REPO, "app/(app)/sepolia/polaris/(views)/markets/page.tsx"), "utf8");
    check(
      "1c. markets/page.tsx declares force-dynamic and no revalidate",
      /export const dynamic = "force-dynamic"/.test(pageSrc) && !/export const revalidate\b/.test(pageSrc),
    );
  }
}

// ── 2. the route's own skeleton ────────────────────────────────────────────
{
  const p = path.join(REPO, "app/(app)/sepolia/polaris/(views)/markets/loading.tsx");
  const src = existsSync(p) ? readFileSync(p, "utf8") : "";
  const mounts = [...src.matchAll(/<SkeletonBlock height=\{sizes\["([a-z-]+)"\]\}/g)].map((m) => m[1]);
  check(
    "2. markets/loading.tsx draws the heading, then mounts page-table's SkeletonBlock",
    src.includes("<RailHeader ") && mounts.length === 1 && mounts[0] === "page-table",
    src ? `mounts: ${mounts.join(", ") || "none"}` : "file missing",
  );
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 } });

async function openListing(url) {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.locator("tr[data-position-row]").first().waitFor({ state: "visible", timeout: 120000 });
  await page.waitForTimeout(1500);
  return page;
}

async function openPosition(url) {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.locator('[data-skel-section="detail-event"]').first().waitFor({ state: "visible", timeout: 120000 });
  await page.waitForTimeout(2000);
  return page;
}

// ── 4. the claimable clause on the liquidation's head ──────────────────────
/** The liquidation's row: the one whose head reads "Liquidated". */
function liquidationCard(page) {
  return page
    .locator('[data-skel-section="detail-event"]', {
      has: page.locator('[data-anatomy~="T1"]', { hasText: /^\s*Liquidated/ }),
    })
    .first();
}

/** The liquidation row's head: its kind, its clauses and its whole text. */
async function liquidationHead(page) {
  const row = liquidationCard(page);
  if ((await row.count()) === 0) return null;
  return row
    .locator('[data-anatomy~="T1"]')
    .first()
    .evaluate((el) => ({
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim(),
      clauses: [...el.querySelectorAll("[data-head-clause]")].map((c) =>
        (c.textContent ?? "").replace(/\s+/g, " ").trim(),
      ),
    }));
}

// The branches the samples and the live rows do not hold, on the model.
if (inPart("fixtures")) {
  const MODEL_PROBE = `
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
const { polarisLiquidationDeltas } = await import(ROOT + "lib/polaris/liquidation-legs.ts");
const base = { eventType: "liquidate", market: "usdp", cdpId: "175", stableSymbol: "USDp", collLiquidated: "4.03", debtLiquidated: "16803.4" };
const coords = { txHash: "0xab", blockNumber: 1, market: "usdp", cdpId: "175" };
const strip = (d) => d.map(({ prov, ...r }) => r);
console.log("RESULT " + JSON.stringify({
  zero: strip(polarisLiquidationDeltas(POLARIS_2026_08, { ...base, collSurplus: "0" }, coords)),
  some: strip(polarisLiquidationDeltas(POLARIS_2026_08, { ...base, collSurplus: "0.5", surplus: { read: true, claim: null } }, coords)),
  claimed: strip(polarisLiquidationDeltas(POLARIS_2026_08, { ...base, collSurplus: "0.5", surplus: { read: true, claim: { block: 1 } } }, coords)),
  unread: strip(polarisLiquidationDeltas(POLARIS_2026_08, { ...base, collSurplus: "0.5" }, coords)),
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
  const line = /RESULT (\{.*\})/.exec(probe.stdout ?? "");
  if (!line) {
    check("4e. the liquidation-legs model probe runs", false, (probe.stderr ?? "").slice(-500));
  } else {
    const got = JSON.parse(line[1]);
    check(
      "4e. a zero surplus draws Seized and Cleared only",
      got.zero.length === 2 && got.zero.map((d) => d.label).join(",") === "Seized,Cleared",
      JSON.stringify(got.zero.map((d) => d.label)),
    );
    const third = got.some[2];
    check(
      "4f. a surplus draws a third, neutral, off-spine Claimable leg in pETH",
      got.some.length === 3 &&
        third?.label === "Claimable" &&
        third.value === 0.5 &&
        third.symbol === "pETH" &&
        third.tone === undefined &&
        third.noSpineCounterpart === true,
      JSON.stringify(third),
    );
  }
}

// ── 5. the learn-more modals' links ────────────────────────────────────────
// The search dialog stays mounted, shut, as an overlay too; it links nowhere.
const MODAL = 'div.fixed.inset-0:has(a[target="_blank"])';
const fetched = new Map();
/** One GET per page (the fragment never reaches the server): its status, and
 *  whether the link's #anchor is an element id in the HTML. */
async function status(url) {
  const page = url.split("#")[0];
  if (!fetched.has(page)) {
    fetched.set(
      page,
      hostFetch(page, { method: "GET", redirect: "follow" })
        .then(async (r) => ({ status: r.status, html: await r.text() }))
        .catch(() => ({ status: 0, html: "" })),
    );
  }
  const r = await fetched.get(page);
  return { status: r.status, anchored: anchorPresent(url, r.html) };
}
async function readModalLinks(page) {
  await page.locator(MODAL).first().waitFor({ state: "visible", timeout: 10000 });
  const links = await page
    .locator(`${MODAL} a[target="_blank"]`)
    .evaluateAll((as) =>
      as.map((a) => ({ label: (a.textContent ?? "").replace(/^↗\s*/, "").trim(), url: a.getAttribute("href") })),
    );
  const title = await page
    .locator(MODAL)
    .locator("h2, h3")
    .first()
    .textContent({ timeout: 5000 })
    .catch(() => "");
  await page.keyboard.press("Escape");
  await page
    .locator(MODAL)
    .first()
    .waitFor({ state: "detached", timeout: 10000 })
    .catch(() => {});
  return { title: (title ?? "").trim(), links };
}
/** Press the "?" in `scope` until its modal shows: a press before hydration is lost. */
async function openModalIn(scope, page) {
  const btn = scope.locator('button[aria-label^="Learn more"]').first();
  for (let i = 0; i < 6; i++) {
    await btn.click({ timeout: 5000 }).catch(() => {});
    const shown = await page
      .locator(MODAL)
      .first()
      .waitFor({ state: "visible", timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    if (shown) return true;
  }
  return false;
}
/** `fetches` also asks each docs page for its status and its anchor. */
async function checkModal(name, { title, links }, { fetches }) {
  const docs = links.filter((l) => {
    try {
      return new URL(l.url).host === DOCS_HOST;
    } catch {
      return false;
    }
  });
  const app = links.some((l) => l.url?.startsWith(APP_URL));
  // The testnet app is no longer a modal link (f7dfc4c5, ui-jobs 314/315):
  // every Quick Link is a docs page.
  check(
    `5. ${name} ("${title}"): ≥ 2 links, each a docs page, no app link`,
    docs.length >= 2 && docs.length === links.length && !app,
    links.map((l) => `${l.label}: ${l.url}`).join(" | "),
  );
  if (!fetches) return;
  const results = await Promise.all(docs.map((l) => status(l.url)));
  const missing = docs.filter((_, i) => !results[i].anchored).map((l) => l.url);
  check(
    `5. live: ${name} ("${title}"): each docs link answers 200 with its anchor on the page`,
    docs.length > 0 && results.every((r) => r.status === 200) && missing.length === 0,
    `docs statuses ${results.map((r) => r.status).join(",")}` +
      (missing.length > 0 ? `; anchor missing: ${missing.join(", ")}` : ""),
  );
}

// ── 4 and 5 on the samples ─────────────────────────────────────────────────
if (inPart("fixtures")) {
  const ctx = await sampleContext(browser);
  const heads = (page) =>
    page
      .locator('[data-event-id] [data-anatomy~="T1"]')
      .evaluateAll((els) => els.map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim()));
  {
    const s = polarisSample("liquidated");
    const { liquidation } = figuresOf(s);
    const id = liquidation.event_key;
    const page = await openSample(ctx, s, { at: id });
    await rowById(page, id).waitFor({ state: "visible", timeout: 60000 });
    const head = await liquidationHead(page);
    const want = `${surplusFig(wad(liquidation.coll_surplus))} surplus`;
    check(
      `4b. liquidated: the liquidation head reads "Liquidated · ${want}", its claim not read`,
      head != null &&
        head.text.startsWith("Liquidated") &&
        head.clauses.length === 1 &&
        head.clauses[0].replace(/\s+/g, "") === want.replace(/\s+/g, ""),
      JSON.stringify(head),
    );
    check(
      "4c. liquidated: the head states no seizure figure",
      head != null &&
        !/Seized|Cleared/.test(head.text) &&
        !head.text.includes(surplusFig(wad(liquidation.coll_liquidated))),
      head?.text ?? "no head",
    );
    await openStanding(page);
    if (
      check(
        "5b. liquidated: the Lifetime flows open their modal",
        // "Learn more" stands beside the copy button where the text is in the summary.
        await openModalIn(page.locator(`${STANDING}, [data-standing-learn]`), page),
      )
    )
      await checkModal("the Lifetime flows", await readModalLinks(page), { fetches: inPart("live") });
    await openPaneTab(page, "explanation");
    if (
      check(
        "5c. liquidated: the liquidation row opens its modal",
        await openModalIn(paneBody(page, "explanation", id), page),
      )
    )
      await checkModal("the liquidation row", await readModalLinks(page), { fetches: inPart("live") });
    await page.close();
  }
  for (const name of ["sample", "repaid"]) {
    // Landing on an event draws a run's rows one by one.
    const s = polarisSample(name);
    const id = s.rows[1].event_key;
    const page = await openSample(ctx, s, { at: id });
    await rowById(page, id).waitFor({ state: "visible", timeout: 60000 });
    const all = await heads(page);
    const surplus = all.filter((t) => /claim|surplus/i.test(t));
    check(
      `4d. ${name}: no head carries a claimable or surplus clause`,
      all.length >= s.rows.length && surplus.length === 0,
      `${all.length} heads, ${surplus.length} with one`,
    );
    await page.close();
  }
  await ctx.close();
}

if (inPart("live")) {
  // ── 3. the Market facet's glyphs ───────────────────────────────────────────
  // An unset Market draws no pill (ui-jobs 801) and the Filters sheet draws a
  // two-option facet as segments without glyphs, so the options are read in the
  // editor of the pill `?market=goldp` sets; the pick is made on the bare
  // listing through the Filters sheet.
  {
    const page = await openListing(`${BASE}/sepolia/polaris?market=goldp`);
    await page
      .locator('[data-skel-section="listing-toolbar"] [data-filter-pill="Market"] [data-pill-open]')
      .first()
      .click();
    const menu = page.locator("[data-pill-editor] [data-pill-option]");
    await menu.first().waitFor({ state: "visible", timeout: 10000 });
    const options = await menu.evaluateAll((els) =>
      els.map((el) => ({
        label: (el.textContent ?? "").trim(),
        imgAlts: [...el.querySelectorAll("img")].map((i) => i.getAttribute("alt")),
      })),
    );
    const usdp = options.find((o) => o.label === "USDp");
    const goldp = options.find((o) => o.label === "GOLDp");
    check(
      "3a. the Market facet's two options each carry the stable's glyph",
      usdp?.imgAlts.includes("USDp") && goldp?.imgAlts.includes("GOLDp"),
      JSON.stringify(options),
    );
    await page.close();
    // The sheet stages the pick; its Show button writes it.
    const bare = await openListing(`${BASE}/sepolia/polaris`);
    await setFilterViaSheet(bare, "market", ["usdp"], {
      scope: bare.locator('[data-skel-section="listing-toolbar"]'),
    });
    await bare.waitForURL(/[?&]market=usdp(&|$)/, { timeout: 15000 }).catch(() => {});
    check("3b. picking USDp writes ?market=usdp", /[?&]market=usdp(&|$)/.test(bare.url()), bare.url());
    await bare.close();
  }

  // ── 4. live: the claim's word on two liquidations ──────────────────────────
  for (const id of ["175", "166"]) {
    const tl = await api(`/api/polaris/timeline?deployment=sepolia-2026-08&market=usdp&id=${id}`);
    const liq = (tl.events ?? []).find((e) => e.context?.data?.eventType === "liquidate");
    const surplus = Number(liq?.context?.data?.collSurplus);
    check(
      `4a. live: usdp/${id}: the timeline API carries a liquidate row with a surplus`,
      liq != null && surplus > 0,
      `collSurplus ${surplus}`,
    );
    const page = await openPosition(`${BASE}/sepolia/polaris/usdp/${id}`);
    const head = await liquidationHead(page);
    // The head's word follows what the timeline's `surplus` says became of it.
    const sur = liq?.context?.data?.surplus;
    const word = sur?.claim ? "claimed" : sur?.read ? "claimable" : "surplus";
    const want = `${surplusFig(surplus)} ${word}`;
    check(
      `4b. live: usdp/${id}: the liquidation head reads "Liquidated · ${want}"`,
      // The figure, the pETH mark and the word sit in one flex box with no text
      // between them: compared without spaces.
      head != null &&
        head.text.startsWith("Liquidated") &&
        head.clauses.length === 1 &&
        head.clauses[0].replace(/\s+/g, "") === want.replace(/\s+/g, ""),
      JSON.stringify(head),
    );
    check(
      `4c. live: usdp/${id}: the head states no seizure figure (Seized and Cleared ride the spine)`,
      head != null && !/Seized|Cleared/.test(head.text),
      head?.text ?? "no head",
    );
    await page.close();
  }

  // ── 5. live: the markets page's modals ─────────────────────────────────────
  {
    const page = await context.newPage();
    await page.goto(`${BASE}/sepolia/polaris/markets`, { waitUntil: "domcontentloaded", timeout: 180000 });
    const btns = page.locator('button[aria-label^="Learn more"]');
    await btns.first().waitFor({ state: "visible", timeout: 60000 });
    // The board's loading state carries a hidden copy of each market card's
    // trigger for about a second after the first one shows; counted then, the
    // loop presses a button that has left the page.
    await page
      .waitForFunction(
        () => [...document.querySelectorAll('button[aria-label^="Learn more"]')].every((b) => b.checkVisibility()),
        null,
        { timeout: 60000 },
      )
      .catch(() => {});
    const n = await btns.count();
    check("5a. live: the markets page carries its inline learn-more triggers", n >= 2, `${n} triggers`);
    for (let i = 0; i < n; i++) {
      // A press before hydration is lost: pressed until the modal shows.
      for (let attempt = 0; attempt < 6; attempt++) {
        await btns.nth(i).click();
        const shown = await page
          .locator(MODAL)
          .first()
          .waitFor({ state: "visible", timeout: 3000 })
          .then(() => true)
          .catch(() => false);
        if (shown) break;
      }
      await checkModal(`live: markets page inline #${i + 1}`, await readModalLinks(page), { fetches: true });
    }
    await page.close();
  }

  // ── 6. the ENS sentence ────────────────────────────────────────────────────
  {
    const html = await hostFetch(`${BASE}/sepolia/polaris/info`).then((r) => r.text());
    check("6. the info page says ENS names resolve on Ethereum mainnet", html.includes("resolve on Ethereum mainnet"));
  }

  // ── 7. the sort label ──────────────────────────────────────────────────────
  {
    const page = await openListing(`${BASE}/sepolia/polaris`);
    const labels = await page
      .locator('[data-skel-section="listing-toolbar"] [data-sort-pill]')
      .evaluateAll((els) => els.map((b) => b.getAttribute("aria-label") ?? ""));
    check(
      '7a. the bare listing\'s sort menu reads "Recent activity"',
      labels.some((l) => l.includes("Recent activity")),
      labels.join(" | "),
    );
    await page.close();
    // The one cross-explorer check that proves the roster-wide sweep: Liquity
    // V2 spelled it "Latest Activity" before every dimension file took the one
    // constant (RECENT_ACTIVITY_LABEL, components/shared/filter-bar/sort-control.tsx).
    const v2 = await openListing(`${BASE}/ethereum/liquity-v2`);
    const v2Labels = await v2
      .locator('[data-skel-section="listing-toolbar"] [data-sort-pill]')
      .evaluateAll((els) => els.map((b) => b.getAttribute("aria-label") ?? ""));
    check(
      "7b. Liquity V2's sort menu reads \"Recent activity\" too, the sweep's one spelling",
      v2Labels.some((l) => l.includes("Recent activity")) && !v2Labels.some((l) => /Latest Activity/i.test(l)),
      v2Labels.join(" | "),
    );
    await v2.close();
  }
}

await context.close();
await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — the markets page reads live under its own skeleton and the chrome is in place`,
);
process.exit(failures ? 1 : 0);
