import { chromium } from "./lib/browser.mjs";
import {
  HEADER_IN_GROUP,
  OPEN_GROUP,
  WHOLE_GROUP,
  chooseGroup,
  groupCount,
  readWaitingGroups,
} from "./lib/group-rows.mjs";
import { openFigureTab, openPaneTab, paneBody, selectRow, ungroupBesidePane } from "./lib/event-pane.mjs";
import { hostFetch } from "./lib/host.mjs";
import { drawWholeList } from "../lib/timeline-draw.mjs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const SPECIMENS = {
  // ⚠️ The delegate specimen must be an OPEN batched trove — the original
  // ebisu/WBTC one closed on chain (2026-06-11; its closeTrove reached the
  // index with the Run 16 gap fill), and NO open batched trove remains on
  // ebisu. Repointed to asymmetry (same shared fork header) 2026-08-11.
  forkDelegate: {
    url: `/ethereum/asymmetry/ysyBOLD/44200710175298985045867238413926232399816914621841575154462571678280218005739`,
    pill: "3.20%",
  },
  // Rate pills state two places on every family since ui-jobs 309 step 2
  // (Miles, 8 Oct 2026: "two places everywhere"); the fork pill read "2.3%" before.
  ebisuIndividual: {
    url: `/ethereum/ebisu/sUSDe/87142273507301491546594869769469556221191943811042234974226220181932990285269`,
    pill: "2.30%",
  },
  asymRun: {
    url: `/ethereum/asymmetry/sUSDS/8309122898133156698498852897464396224593631760337811282458430493454418132410`,
  },
  v2: {
    url: `/ethereum/liquity-v2/trove/WETH/102036905498439360210701303197562255497830229508729325448634378946648943354674`,
  },
};

function assert(c, m) {
  if (!c) throw new Error("FAIL: " + m);
  console.log("  ok:", m);
}

const browser = await chromium.launch();

async function load(page, url) {
  // Retry: the fork troves/timeline endpoints are intermittently flaky.
  for (let i = 0; i < 3; i++) {
    await page.goto(BASE + url, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    if ((await page.locator("[data-pane-card] [data-pane-title]").count()) > 0) {
      // Beside a pane the list draws only the rows near the window, and the
      // specimen's pill can sit on its oldest row: every row is drawn first.
      return (await drawWholeList(page)).complete;
    }
  }
  return false;
}

// ── The run folder's expectation, read off the served folders ──────────────
// Since row-cut batch 7 (web 2026-09-28) rails-server groups the fork
// timelines: the page draws the folders the grouped answer's `rowPlan` names,
// each carrying its member count and its debt and collateral legs in raw units.
// The page words them debt first: "cleared" the debt, "reduced" the collateral.

/** A leg's raw amount at its decimals, as a float for the compact form. */
const legValue = (leg) => Number(BigInt(leg.amount)) / 10 ** leg.decimals;

/** Every redemption folder in the grouped answer, newest first (the page's
 *  order), each with the two sums its header carries. */
function redemptionFolders(served) {
  return (served.rowPlan ?? [])
    .filter((r) => r.kind === "folder" && r.folder.kind === "redemption")
    .map((r) => r.folder)
    .sort((a, b) => b.ordinalLast - a.ordinalLast)
    .map((f) => {
      const leg = (asset) => f.legs.find((l) => l.asset === asset);
      return { count: f.count, cleared: legValue(leg("debt")), reduced: legValue(leg("collateral")) };
    });
}

// Scan every span for a rate-pill: text like "4.30%" / "2.3%", report computed colours.
async function pills(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of Array.from(document.querySelectorAll("span"))) {
      const t = (el.textContent || "").trim();
      if (!/^\d+\.\d+%$/.test(t)) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      // Walk up to the lozenge (the styled background) if this is the inner text.
      let box = el;
      for (let d = 0; d < 3 && box; d++) {
        const bcs = getComputedStyle(box);
        if (bcs.backgroundColor && bcs.backgroundColor !== "rgba(0, 0, 0, 0)") break;
        box = box.parentElement;
      }
      const bcs = box ? getComputedStyle(box) : cs;
      out.push({
        text: t,
        color: cs.color,
        bg: bcs.backgroundColor,
        display: cs.display,
        visible: r.width > 0 && r.height > 0,
        hasGlyph: !!(box && box.querySelector("svg")),
      });
    }
    return out;
  });
}

let failures = 0;
/** `grouped` keeps "Group like events" on: a group is then one row. */
async function run(name, fn, { grouped = false } = {}) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1600 },
    colorScheme: "light",
  });
  if (!grouped) await ungroupBesidePane(page);
  try {
    await fn(page);
  } catch (e) {
    console.log(`  ❌ ${e.message}`);
    failures++;
  } finally {
    await page.close();
  }
}

// ── 1. Delegate (batched) pill — pink, the figure alone, visible at ≥640px ──
await run("fork delegate pill", async (page) => {
  console.log("\n[fork delegate pill — openTroveAndJoinBatch, batched (asymmetry specimen)]");
  const ok = await load(page, SPECIMENS.forkDelegate.url);
  assert(ok, "page rendered cards, every row drawn");
  const ps = await pills(page);
  console.log("    pills:", JSON.stringify(ps.slice(0, 6)));
  // The lozenge is the span laid out as a box and carrying a background
  // (RatePillShell / DelegateRatePillShell): the row's flank draws it
  // inline-block (globals.css, "A figure too long for its flank").
  const delegate = ps.find(
    (p) =>
      p.text === SPECIMENS.forkDelegate.pill && /^inline-(flex|block)$/.test(p.display) && p.bg !== "rgba(0, 0, 0, 0)",
  );
  assert(delegate, `delegate pill lozenge "${SPECIMENS.forkDelegate.pill}" present (2dp, coloured background)`);
  // ui-jobs 408: the pill carries the figure alone; the person glyph is the
  // badge on the spine node.
  assert(!delegate.hasGlyph, "delegate pill carries no glyph (the figure alone)");
  // The delegate set the rate: its badge sits on the % leg, and the open's
  // token discs stay the owner's.
  const rateLegs = await page
    .locator('[data-spine-rate-leg="third-party"] [data-spine-actor-badge="third-party"]')
    .count();
  assert(rateLegs > 0, `the % leg wears the delegate's third-party badge (${rateLegs})`);
  // The open's spine cell (its pill and flanks).
  const openNode = page.locator('[data-anatomy="L3"]:has([data-spine-rate-leg="third-party"])').first();
  const discBadges = await openNode.locator("[data-spine-actor-badge]:not([data-spine-rate-leg] *)").count();
  assert(
    (await openNode.count()) > 0 && discBadges === 0,
    `the open's pill and token discs carry no actor badge (${discBadges})`,
  );
  // Theme colours are oklch(L C H) — a pink pill is saturated (chroma ≳ 0.1); a
  // neutral individual pill is ~0 chroma. Assert the delegate colour is saturated.
  // A production build (`next build`) writes them as lab(L a b), where the
  // chroma is the length of (a, b) on a scale about 250 times oklch's.
  const lab = delegate.color.match(/lab\(\s*[\d.]+\s+(-?[\d.]+)\s+(-?[\d.]+)/);
  const chroma = lab
    ? Math.hypot(Number(lab[1]), Number(lab[2])) / 250
    : Number((delegate.color.match(/oklch\(\s*[\d.]+\s+([\d.]+)/) || [])[1] || 0);
  assert(chroma > 0.1, `delegate pill colour is saturated/pink (${delegate.color}, chroma ${chroma})`);
  assert(delegate.visible && delegate.display !== "none", "delegate pill visible at 1280px (survives spine hand-off)");
});

// ── 2. Individual rate pill + paired detail stat (receipt identity) ──
await run("ebisu individual pill + detail", async (page) => {
  console.log("\n[ebisu individual rate pill — unbatched Adjusted rate]");
  const ok = await load(page, SPECIMENS.ebisuIndividual.url);
  assert(ok, "page rendered cards, every row drawn");
  const ps = await pills(page);
  const indiv = ps.find((p) => p.text === SPECIMENS.ebisuIndividual.pill);
  assert(indiv, `individual pill "${SPECIMENS.ebisuIndividual.pill}" present (2dp)`);
  const m = indiv.color.match(/\d+/g).map(Number);
  assert(!(m[0] > 150 && m[1] < 90), `individual pill NOT pink (neutral ${indiv.color})`);
  assert(indiv.visible, "individual pill visible at 1280px");
  // Select the "Adjusted rate" row that carries the pill (the head's
  // participle, rails-ops decision 0045): its sheet in the pane's Figures tab
  // carries the paired "Interest rate" stat with the same 2-dp value (the
  // receipt identity).
  const id = await page.evaluate((pill) => {
    const row = [...document.querySelectorAll("[data-event-id]")].find(
      (r) =>
        r.querySelector("[data-pane-title]")?.textContent.trim() === "Adjusted rate" &&
        [...r.querySelectorAll('[data-anatomy="L3"] span')].some((e) => e.textContent.trim() === pill),
    );
    return row?.getAttribute("data-event-id") ?? null;
  }, SPECIMENS.ebisuIndividual.pill);
  assert(id != null, `a row reads "Adjusted rate" with the ${SPECIMENS.ebisuIndividual.pill} pill`);
  assert(await selectRow(page, id), "a press selects the row");
  assert(await openPaneTab(page, "figures"), "the pane's Figures tab shows");
  assert(await openFigureTab(page, "risk"), "its Risk and limits tab shows");
  const sheet = await paneBody(page, "figures", id).innerText();
  assert(
    /^Interest rate$/im.test(sheet),
    "the sheet shows the paired 'Interest rate' stat (pill and sheet one receipt)",
  );
  assert(sheet.includes(SPECIMENS.ebisuIndividual.pill), "the sheet's rate shows 2.30% (matches the pill's echo key)");
});

// ── 3. Redemption run folder — its header's Σ against the grouped answer ──
//
// A redemption run is a FOLDER row: a Σ glyph, the summed Cleared (debt) / Reduced (collateral)
// pairs, the folder's date range, and an aria-label naming the members and the
// sums. Beside a pane it is one row: a press shows its sums in the pane, and its
// events stand as rows with "Group like events" off.
//
// NOTHING BELOW IS PINNED. The trove is live and collects redemptions, so the
// expectation is the newest redemption folder of the grouped answer the page
// reads. A drift between the two is the finding.
const asymmetryFolder = async (page) => {
  console.log("\n[asymmetry redemption run folder — header Σ against the grouped answer]");
  const unanswered = new Set();
  page.on("request", (r) => unanswered.add(r));
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (r) => unanswered.delete(r));
  // The page asks again after a wait where the server says so (lib/api/fetch-patiently.ts).
  const putOff = [];
  page.on("response", (r) => {
    if (r.status() === 429 || r.status() === 503) putOff.push(`${r.status()} ${r.url().replace(BASE, "")}`);
  });
  const ok = await load(page, SPECIMENS.asymRun.url);
  assert(ok, "page rendered cards, every row drawn");

  // Read the history AFTER the page has it, so both sides see the same head.
  const [, , , branch, troveId] = SPECIMENS.asymRun.url.split("/");
  const res = await hostFetch(`${BASE}/api/asymmetry/${branch}/${encodeURIComponent(troveId)}/timeline?group=1`);
  assert(res.ok, `served timeline answered (${res.status})`);
  const served = await res.json();
  assert(served.grouped === true, "the timeline answers grouped");
  const expected = redemptionFolders(served);
  console.log(
    "    folders from the grouped answer:",
    JSON.stringify(expected.slice(0, 3).map((f) => ({ n: f.count, cleared: f.cleared, reduced: f.reduced }))),
  );
  assert(expected.length > 0, `the grouped answer holds at least one redemption folder (${expected.length})`);

  // A folder is a group frame (lib/group-rows.mjs): its header is named "72
  // redemptions, #97–168, 1 Sep 2026 to 27 Sep 2026: cleared 2,010 USDaf,
  // reduced 1,798 sUSDS" (the sums at `spokenAmount`'s places).
  const frames = page.locator(WHOLE_GROUP, { has: page.locator(`${HEADER_IN_GROUP}[aria-label*=" redemptions, "]`) });
  assert((await frames.count()) > 0, `run folder rows rendered, named by their members (${await frames.count()})`);
  const frame = frames.first();
  const row = frame.locator(HEADER_IN_GROUP).first();
  const closedAria = await row.getAttribute("aria-label");

  const first = expected[0];
  const stated = groupCount(closedAria);
  assert(stated === first.count, `row states ${stated} members — the count its folder holds (${first.count})`);

  const spoken = (v) =>
    Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 1 ? 2 : 4 });
  const figure = (verb) => (closedAria.match(new RegExp(`${verb} ([0-9][0-9.,]*)`)) ?? [])[1];
  const cleared = spoken(first.cleared);
  const reduced = spoken(first.reduced);
  assert(
    figure("cleared") === cleared,
    `"cleared ${cleared}" is the Σ of the folder's debt deltas (row says ${figure("cleared")})`,
  );
  assert(
    figure("reduced") === reduced,
    `"reduced ${reduced}" is the Σ of the folder's collateral deltas (row says ${figure("reduced")})`,
  );
  assert(
    closedAria.indexOf("cleared") >= 0 && closedAria.indexOf("cleared") < closedAria.indexOf("reduced"),
    "the row names the debt first (cleared before reduced)",
  );

  const events = await page.locator(`${WHOLE_GROUP} [data-event-id], ${WHOLE_GROUP} [data-group-pill]`).count();
  assert(events === 0, `the folder is one row, with no event and no pill in it (${events})`);
  const key = await chooseGroup(page, frame);
  assert(key != null, "a press on the folder's row chooses it");
  assert(await openPaneTab(page, "figures"), "the pane's Figures tab shows");
  // The sums wait for one request, the folder's events: a skeleton stands till it answers.
  const figures = page.locator(`[data-event-pane] [data-pane-slot="figures"] [data-pane-body="${key}"]`).first();
  const from = Date.now();
  const landed = await figures
    .and(page.locator(":not(:has([data-sheet-skeleton], [data-pending-bar]))"))
    .waitFor({ state: "attached", timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  const waited = ((Date.now() - from) / 1000).toFixed(1);
  const open = [...unanswered].map((r) => r.url().replace(BASE, "")).join(", ") || "none";
  assert(
    landed,
    `the folder's figures land within 15 s (waited ${waited} s; requests still open: ${open}; told to wait: ${putOff.join(", ") || "none"})`,
  );
  const said = await figures.innerText({ timeout: 5000 }).catch(() => "");
  assert(/\d/.test(said), `the pane draws the folder's figures (${said.replace(/\s+/g, " ").slice(0, 80)})`);
};
await run("asymmetry run folder", asymmetryFolder, { grouped: true });

await run("asymmetry run folder's events", async (page) => {
  console.log("\n[asymmetry redemption run folder — its events, grouping off]");
  assert(await load(page, SPECIMENS.asymRun.url), "page rendered cards, every row drawn");
  const frames = await page.locator(`${OPEN_GROUP}, [data-group-load]`).count();
  assert(frames > 0, `the list holds a folder (${frames})`);
  await readWaitingGroups(page, { max: 1 });
  const members = await page.locator(`${OPEN_GROUP} [data-event-id]`).count();
  assert(members > 0, `the folder's events stand as rows (${members})`);
});

// ── 4. V2 regression — the shared-module pills still render on V2 ──
await run("liquity-v2 regression", async (page) => {
  console.log("\n[liquity-v2 regression — moved rate pills still render]");
  await page.goto(BASE + SPECIMENS.v2.url, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  const cards = await page.locator("text=/Trove|Borrow|Open|Interest/i").count();
  assert(cards > 0, "V2 trove page rendered");
  const ps = await pills(page);
  console.log("    v2 pills:", JSON.stringify(ps.slice(0, 5)));
  assert(ps.length > 0, "V2 renders at least one rate pill (UserGlyph/RatePill moved cleanly)");
  const errors = await page.locator("text=/Application error|Unhandled Runtime/i").count();
  assert(errors === 0, "no runtime error on the V2 page");
});

await browser.close();
if (failures > 0) {
  console.log(`\n❌ ${failures} render check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\n✅ all render checks passed");
}
