// Browser-verify the third-party-action spine treatment: the pink external
// badge annotates the token flow instead of replacing it.
//
// Two halves:
//   A. Structural (via the temporary /__spine-probe route) — the SpineColumn
//      cases no live position can reach, chiefly `externalParty` with no token
//      rows, which must fall back to the standalone glyph rather than paint a
//      blank spine slot.
//   B. Live (the Morpho fixture below) — 554 of its 572 events were
//      executed by an authorised operator and 18 by the owner, so ONE page
//      carries both treatments and they can be compared without navigating.
//
// Run with the dev server up: BASE=http://localhost:3001 node scripts/verify/verify-external-spine.mjs
// Section A (probeStructural) writes a throwaway route and relies on the dev
// server's hot reload to serve it — it cannot pass against a deployed preview,
// which cannot pick up a local file write, whatever BASE names. Sections B–D
// read fixtures only and carry the bypass header — see lib/host.mjs.
//
// Repointed for ui-jobs 432: the spine is read by its hooks (data-spine-node,
// data-spine-actor-badge, data-spine-dotted) in place of class names and
// inline colours; the check badge and a warning carry the actor's badge beside
// their own, so those checks read a corner each and the critical ink; D (the
// flank's receipt echo) is dropped, the spine carrying no receipts.

import { chromium } from "playwright";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { armInspector } from "./lib/prov-inspector.mjs";
import { drawsPane, standsPane, ungroupBesidePane } from "./lib/event-pane.mjs";
import { BASE, bypassHeaders } from "./lib/host.mjs";

// Section A needs SpineColumn rendered in states no live position reaches, so it
// writes a throwaway route, drives it, and removes it again — the repo keeps no
// debug page, and the check stays runnable rather than becoming a comment. The
// folder canNOT be `_`-prefixed: Next treats those as private and 404s them.
const PROBE_DIR = "app/(app)/spine-probe-tmp";
const PROBE_PAGE = `"use client";

import { SpineColumn } from "@/components/shared/spine-column";

export default function SpineProbePage() {
  return (
    <div className="flex gap-8 p-8">
      {/* isLast={false} throughout: the spine line only renders when a card
          follows, and the dotted-vs-solid assertion needs it drawn. */}
      <div data-probe="undefined-tokens">
        <SpineColumn externalParty dotted isLast={false} />
      </div>
      <div data-probe="empty-tokens">
        <SpineColumn externalParty tokens={[]} dotted isLast={false} />
      </div>
      <div data-probe="flow">
        <SpineColumn
          externalParty
          tokens={[{ symbol: "USDC", direction: "right", value: 1234 }]}
          dotted
          isLast={false}
        />
      </div>
      <div data-probe="explicit-badge-wins">
        <SpineColumn externalParty tokens={[{ symbol: "USDC", badge: "check" }]} dotted isLast={false} />
      </div>
      <div data-probe="warning-wins">
        <SpineColumn
          icon="warning"
          warningTone="critical"
          externalParty
          dotted
          isLast={false}
        />
      </div>
      <div data-probe="owner-acted">
        <SpineColumn tokens={[{ symbol: "USDC", direction: "right", value: 1234 }]} isLast={false} />
      </div>
    </div>
  );
}
`;

const VIEWPORT = { width: 1440, height: 1100 };
// SPINE_FIXTURE= tries another position in its place (a re-pick).
const FIXTURE =
  process.env.SPINE_FIXTURE ??
  // Re-picked 5 Nov 2026: 0x405d… closed on 22 Oct. This position is open and
  // run by c0ffeebabe.eth (554 of its 572 events), so one page carries the
  // badge, the ENS-named actor and the operator bullet.
  "/ethereum/morpho/85ab69d50add7daa0934b5224889af0a882f2e3b4572d82c771dd0875f4eaa9b-0x46d785c75bfb6d8bc27ae87c114437447e413b0f";
const LIQ_FIXTURE =
  "/ethereum/morpho/3a85e619751152991742810df6ec69ce473daef99e28a64ab2340d7b7ccfee49-0x1f1de251ee59f4272ac21ffda2bd4dfc40c81912";

// The event card's row (event-card.tsx).
const CARD_ROOT = '[data-skel-section="detail-event"]';
// The spine column itself (spine-column.tsx root, which holds its node).
const SPINE = "div:has(> [data-spine-node])";

let pass = 0;
let fail = 0;
const failures = [];
const ok = (m) => {
  pass++;
  console.log(`PASS: ${m}`);
};
const bad = (m) => {
  fail++;
  failures.push(m);
  console.log(`FAIL: ${m}`);
};

/** What a spine column is drawing, read from the DOM rather than inferred. */
const READ_SPINE = `(el) => {
  const svgs = [...el.querySelectorAll('svg')];
  return {
    // The actor badge naming a third party (spine-column.tsx ActorBadge).
    externalBadge: !!el.querySelector('[data-spine-actor-badge="third-party"]'),
    // The standalone glyph: a STROKED pink user icon, not a filled badge.
    standaloneGlyph: svgs.some((s) => (s.getAttribute('stroke') || '') === 'var(--color-pink-500)'),
    tokenIcons: el.querySelectorAll('img, [class*="token"]').length,
    checkBadge: [...el.querySelectorAll('div')].some(
      (d) => (d.style.backgroundColor || '').replace(/\\s/g, '') === 'rgb(34,197,94)',
    ),
    // The node's line ink: "party" for a third party's act, a warning's tone.
    dottedInk: el.querySelector('[data-spine-dotted]')?.getAttribute('data-spine-dotted') ?? null,
    dotted: !!el.querySelector('[data-spine-dotted]'),
    flankText: (el.textContent || '').trim(),
  };
}`;

async function probeStructural(page) {
  console.log("\n── A. structural (/__spine-probe) ──────────────────────────");
  mkdirSync(PROBE_DIR, { recursive: true });
  writeFileSync(`${PROBE_DIR}/page.tsx`, PROBE_PAGE);
  // The dev server picks a new route up on its own clock, and a busy one
  // answers 404 while it compiles one (47 s on 5 Nov 2026): asked until it
  // serves, for up to two minutes.
  let res = null;
  for (let i = 0; i < 48; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    res = await page.goto(`${BASE}/spine-probe-tmp`, { waitUntil: "networkidle", timeout: 60_000 }).catch(() => null);
    if (res && res.status() < 400) break;
  }
  if (!res || res.status() >= 400) {
    bad(`probe route returned ${res && res.status()} — cannot run structural checks`);
    return;
  }
  await page.waitForSelector("[data-probe]", { timeout: 30_000 });

  const readAt = async (name) => {
    const el = await page.$(`[data-probe="${name}"] ${SPINE}`);
    if (!el) return null;
    return page.evaluate(new Function("el", `return (${READ_SPINE})(el)`), el);
  };

  const undef = await readAt("undefined-tokens");
  if (!undef) bad("probe: no spine rendered for undefined tokens");
  else if (undef.standaloneGlyph && !undef.externalBadge)
    ok("externalParty + tokens=undefined → standalone pink glyph (no blank slot)");
  else bad(`externalParty + tokens=undefined → ${JSON.stringify(undef)}`);

  const empty = await readAt("empty-tokens");
  if (empty && empty.standaloneGlyph && !empty.externalBadge)
    ok("externalParty + tokens=[] → standalone pink glyph (empty array, not just undefined)");
  else bad(`externalParty + tokens=[] → ${JSON.stringify(empty)}`);

  const flow = await readAt("flow");
  // The flank renders COMPACT (fmtSpine): 1234 → "1.2K".
  if (flow && flow.externalBadge && !flow.standaloneGlyph && flow.tokenIcons > 0 && /1\.2K/.test(flow.flankText))
    ok("externalParty + a token row → token flow KEPT, pink badge overlaid, flank value present");
  else bad(`externalParty + a token row → ${JSON.stringify(flow)}`);
  if (flow && flow.dottedInk === "party") ok("externalParty rows carry the dotted spine in the party ink");
  else bad(`externalParty row's spine is not dotted → ${JSON.stringify(flow && flow.dotted)}`);

  // The row's own badge sits bottom-right and who acted top-left, a corner
  // each (spine-column.tsx); the check badge no longer displaces the actor's.
  const explicit = await readAt("explicit-badge-wins");
  if (explicit && explicit.checkBadge && explicit.externalBadge)
    ok("an explicit row badge (check) and the third party's badge take a corner each");
  else bad(`explicit badge case → ${JSON.stringify(explicit)}`);

  // A warning is a change the owner did not make, so it carries the third
  // party's badge; its line keeps the critical tone over the party ink.
  const warn = await readAt("warning-wins");
  if (warn && warn.dottedInk === "critical" && !warn.standaloneGlyph)
    ok("icon='warning' still wins over externalParty — liquidation keeps its critical tone");
  else bad(`warning case → ${JSON.stringify(warn)}`);

  const owner = await readAt("owner-acted");
  if (owner && !owner.externalBadge && owner.tokenIcons > 0 && !owner.dotted)
    ok("owner-acted control: token flow, no badge, SOLID spine");
  else bad(`owner-acted control → ${JSON.stringify(owner)}`);
}

/** The load-bearing one. The spine flank is a <Prov echo>; if its receipt key
 *  (`receiptKeyIn`: label, value and symbol; inside an event card the value is
 *  read without its sign, thousands commas or trailing fractional zeros, and a
 *  figure naming no token takes its twin's symbol, lib/shared/receipt-key.ts)
 *  does not match the header's
 *  registered receipt, NOTHING visible breaks — the flank just stops being targetable.
 *  Worse, a miss still opens a popover (handlePick falls back to the echo's own
 *  entry), so "a receipt opened" proves nothing.
 *
 *  The real signature is `locateEntries`: it stamps data-prov-active on EVERY
 *  entry sharing the pinned key. Resolved → the flank AND the header's value
 *  span both light up (≥2). Drifted → only the flank does (1). */
async function probeEcho(page) {
  console.log("\n── D. flank echo resolves to the header receipt ─────────────");
  await page.goto(`${BASE}${FIXTURE}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.waitForSelector(CARD_ROOT, { timeout: 90_000 });
  await page.waitForTimeout(2000);

  if (!(await armInspector(page))) {
    bad("the profile menu's switch does not arm this page — cannot test the echo");
    return;
  }
  await page.waitForTimeout(400);

  const FLANK =
    "span.justify-self-end.pr-5 > span.prov-locate-box, span.justify-self-start.pl-5 > span.prov-locate-box";
  const flanks = await page.$$(FLANK);
  console.log(`   ${flanks.length} spine flanks present (0 before this change — the glyph displaced them)`);
  if (flanks.length === 0) {
    bad("no spine flank spans exist on third-party rows — the echo cannot resolve");
    return;
  }

  let resolved = 0;
  let lonely = 0;
  for (const flank of flanks.slice(0, 4)) {
    // Sticky mode: a pick moves the popover and leaves the tool ARMED. Re-arming
    // between picks would toggle it OFF on alternate rounds (which is what
    // produced phantom empty results the first time this ran) — so just check
    // the armed state and only re-arm when it has actually dropped, which is
    // what armInspector does: it reads the armed state before it clicks anything.
    await armInspector(page);
    await flank.click();
    await page.waitForTimeout(400);
    const stamped = await page.evaluate(() =>
      [...document.querySelectorAll("[data-prov-active]")].map((el) => ({
        text: (el.textContent || "").trim().slice(0, 24),
        // The spine column root is `hidden sm:flex`; the header's value span
        // carries `sm:hidden`, which is a DIFFERENT class — so this cleanly
        // separates "the flank" from "the header receipt it must reach".
        inSpine: !!el.closest("div.hidden"),
      })),
    );
    if (stamped.length >= 2 && stamped.some((s) => !s.inSpine)) resolved++;
    else {
      lonely++;
      console.log(`   unresolved pick → ${JSON.stringify(stamped)}`);
    }
  }

  if (resolved > 0 && lonely === 0)
    ok(`${resolved}/${resolved} flank picks light up the header receipt too — the echo resolves to its key`);
  else bad(`${lonely} of ${resolved + lonely} flank picks stamped ONLY the flank — the echo key has drifted`);
}

async function probeLive(page) {
  console.log("\n── B. live fixture (Morpho, 554 third-party rows) ───────────");
  await page.goto(`${BASE}${FIXTURE}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.waitForSelector(CARD_ROOT, { timeout: 90_000 });
  await page.waitForTimeout(2500); // let ENS resolve + the window settle

  // Beside a pane a third party's row draws no badge: its dotted line in the
  // party ink says who acted.
  const pane = drawsPane(FIXTURE);
  if (pane && !(await standsPane(page))) {
    bad("no pane stands beside the timeline");
    return;
  }

  const cards = await page.$$(CARD_ROOT);
  console.log(`   ${cards.length} event cards in the window`);

  let badged = 0;
  let glyphOnly = 0;
  let plain = 0;
  let dupes = 0;
  const samples = [];
  // Scan the WHOLE window, not a prefix: the owner-acted rows on this position
  // sit at newest-first index 41 and 155-164, so a 25-card sample would report
  // "nothing to compare against" and quietly skip the contrast this page exists
  // to provide.
  for (const card of cards) {
    const spine = await card.$(SPINE);
    if (!spine) continue;
    const s = await page.evaluate(new Function("el", `return (${READ_SPINE})(el)`), spine);
    // innerText, NOT textContent: the hand-off works by `sm:hidden` on the
    // header's value span, so textContent would happily report an amount that
    // is display:none and the duplication check could never fail.
    const headerText = await card.evaluate((el) => {
      const h = el.querySelector('[data-anatomy~="T1"]');
      return h ? h.innerText || "" : "";
    });
    // Beside a pane the node is a dot, and the row's spine cell holds the amount.
    const flankText = pane
      ? await card.evaluate((el) => el.querySelector(".spine-cell")?.innerText ?? "")
      : s.flankText;
    const flank = (flankText.match(/[\d,]+\.?\d*/) || [])[0];
    // The hand-off: with the flank drawn, the header must NOT also paint the
    // same magnitude at this width.
    const headerHasSameNumber = flank && headerText.includes(flank);
    if (pane ? s.dottedInk === "party" && flank : s.externalBadge) {
      badged++;
      if (headerHasSameNumber) dupes++;
      if (samples.length < 3) samples.push({ flank, dotted: s.dotted, headerText: headerText.slice(0, 90) });
    } else if (s.standaloneGlyph || (pane && s.dottedInk === "party")) glyphOnly++;
    else plain++;
  }

  console.log(`   badged=${badged} standalone-glyph=${glyphOnly} plain=${plain}`);
  for (const s of samples) console.log(`   sample: flank=${s.flank} dotted=${s.dotted} header="${s.headerText}"`);

  const mark = pane ? "a line in the party ink" : "pink badge";
  if (badged > 0) ok(`${badged} third-party rows render token flow + ${mark} (was: a lone glyph, no flow)`);
  else bad(`no third-party rows found — ${mark} is not reaching the live page`);

  if (glyphOnly === 0) ok("no third-party row fell back to the bare glyph (all have a flow to draw)");
  else console.log(`   note: ${glyphOnly} row(s) used the standalone-glyph fallback`);

  if (dupes === 0) ok("no row paints its amount twice (header hand-off intact after dropping isPassive)");
  else bad(`${dupes} row(s) show the same magnitude in BOTH header and spine flank`);

  if (plain > 0) ok(`${plain} owner-acted row(s) on the same page render without it — the two treatments differ`);
  else console.log("   note: no owner-acted row in the first 25 cards to compare against");

  // The actor chip, ENS-resolved: the name lands after the page, so it is
  // waited for (60 s) before the chip is read.
  await page
    .waitForFunction(
      () => [...document.querySelectorAll("span.font-medium")].some((s) => /\.eth$/.test(s.textContent || "")),
      null,
      { timeout: 60_000 },
    )
    .catch(() => {});
  const chip = await page.evaluate(() => {
    const el = [...document.querySelectorAll("span.font-medium")].find((s) => /\.eth$|^0x/.test(s.textContent || ""));
    return el ? el.textContent : null;
  });
  if (chip && chip.endsWith(".eth")) ok(`actor chip reverse-resolved: "${chip}"`);
  else bad(`actor chip did not resolve to a name — got ${JSON.stringify(chip)}`);

  // The overview's line on who else ran the position.
  await page
    .waitForFunction(() => /run by another account/.test(document.body.textContent || ""), null, { timeout: 90_000 })
    .catch(() => {});
  await page.waitForTimeout(2000); // the operator's ENS name, behind the bullet
  const bodyText = await page.evaluate(() => document.body.textContent || "");
  if (/run by another account/.test(bodyText)) {
    ok("position overview states the third-party execution fact");
    const m = bodyText.match(/[^.]{0,120}run by another account[^.]{0,200}/);
    if (m) console.log(`   → ${m[0].replace(/\s+/g, " ").slice(0, 320)}`);
    // The bullet names the leading POOL CALLER (the account Morpho saw); the
    // chip above names the transaction's signer. On this fixture the caller
    // is a contract with no ENS name and the signer is c0ffeebabe.eth, so the
    // bullet stating no name is right; it is noted, not held.
    if (/through \S+\.eth/.test(bodyText)) ok("…and names the leading operator where ENS resolves it");
    else console.log("   note: the bullet names no operator (the leading pool caller has no ENS name)");
  } else bad("position overview does not mention third-party execution");

  await page.screenshot({ path: "/tmp/external-spine-live.png", fullPage: false });
}

async function probeLiquidation(page) {
  console.log("\n── C. liquidation fixture (critical must still win) ─────────");
  await page.goto(`${BASE}${LIQ_FIXTURE}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  await page.waitForSelector(CARD_ROOT, { timeout: 90_000 });
  await page.waitForTimeout(1500);
  // The two liquidations sit at newest-first index 317 and 369, past the first
  // render window (`TIMELINE_PAGE_ROWS` in lib/shared/timeline-opening-balance.ts)
  // — grow it with the timeline's own "Show more" control rather than declaring
  // the check unexercisable. The loop presses until the 370th row is painted or
  // the control is gone, so it does not have to know the window's grain: a fixed
  // press count silently stops short the day that constant is halved, and this
  // probe's miss reads as "nothing to assert" rather than as a failure.
  for (let i = 0; i < 20; i++) {
    if ((await page.$$(CARD_ROOT)).length > 370) break;
    const more = await page.$('button:has-text("more")');
    if (!more) break;
    await more.click();
    await page.waitForTimeout(900);
  }
  const cards = await page.$$(CARD_ROOT);
  console.log(`   ${cards.length} event cards after growing the window`);
  let liqSeen = 0;
  let liqBadged = 0;
  for (const card of cards) {
    const spine = await card.$(SPINE);
    if (!spine) continue;
    const s = await page.evaluate(new Function("el", `return (${READ_SPINE})(el)`), spine);
    const head = await card.evaluate((el) => el.querySelector('[data-anatomy~="T1"]')?.innerText ?? "");
    if (!/Liquidat/.test(head)) continue;
    liqSeen++;
    if (s.dottedInk !== "critical" || s.standaloneGlyph) liqBadged++;
  }
  if (liqSeen === 0) console.log("   note: no liquidation row in the reachable window — nothing to assert");
  else if (liqBadged === 0) ok(`${liqSeen} liquidation row(s) keep the critical tone`);
  else bad(`${liqBadged} of ${liqSeen} liquidation rows lost the critical tone — critical must win`);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: VIEWPORT, extraHTTPHeaders: bypassHeaders() });
// Beside a pane a grouped run is one row: each event is read as its own.
await ungroupBesidePane(context);
const page = await context.newPage();
try {
  await probeStructural(page);
  await probeLive(page);
  await probeLiquidation(page);
  // D dropped: the spine carries no receipts since TO-DO-mobile-timeline
  // decision 13 (spine-column.tsx data-prov-exempt), so its flank has no echo
  // to resolve to the header's receipt; probeEcho stays for the record.
} catch (err) {
  bad(`threw: ${err && err.message}`);
} finally {
  // Always, including on a throw — a leftover debug route inside (app) breaks
  // its SIBLING routes' dev compile, not just its own.
  rmSync(PROBE_DIR, { recursive: true, force: true });
  // ⚠️ Next generates a type stub per route under .next/types, and removing the
  // route does NOT remove it. Left behind, it fails `tsc --noEmit` with
  // "Cannot find module .../spine-probe-tmp/page.js" — i.e. running this check
  // turns the repo's own correctness gate red on a tree that is fine. Clear it
  // with the route it describes.
  rmSync(`.next/types/${PROBE_DIR}`, { recursive: true, force: true });
  await browser.close();
}

console.log(`\n=== SUMMARY === PASS=${pass} FAIL=${fail}`);
for (const f of failures) console.log(`  - ${f}`);
console.log(fail === 0 ? "ALL CHECKS: PASS" : "ALL CHECKS: FAIL");
process.exit(fail === 0 ? 0 : 1);
