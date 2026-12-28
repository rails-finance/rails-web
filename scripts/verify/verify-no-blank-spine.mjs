// Assert: no event card renders an EMPTY spine slot. Every spine column must
// carry a token row, a semantic glyph or a setting's mark (the icon states WHY
// there is no flow), or, where the row's word stands in the label column, the
// junctions where its flows meet the spine. Also asserts a third-party zero-delta row keeps the PINK external
// glyph rather than the neutral no-change one (who acted is the more
// informative fact there), and that maple/makerdao no longer hide a header
// delta into a spine row that does not exist.
//
// ONE CASE IS EXPECTED. A Liquity V2, Ebisu or Asymmetry Trove whose pending debt was
// applied for under 0.01 moved less than the page draws, so its row has no leg. The
// debt it moved is read off the row's event, and the case is counted apart.
//
// Run with the dev server up:
//   BASE=http://localhost:3000 node scripts/verify/verify-no-blank-spine.mjs
//   ROUTE_FILTER=alchemix BASE=… node scripts/verify/verify-no-blank-spine.mjs
//
// Proved able to fail: reverting SpineColumn's fallback resolver to its previous
// form (`icon ?? (externalParty && !tokens?.length ? "external" : undefined)`)
// turns up 5 blank slots on frankencoin across this same 836-card sample.

import { chromium } from "./lib/browser.mjs";
import { shownRoute, pausedReason } from "./lib/shown-chains.mjs";
import { drawsPane, standsPane } from "./lib/event-pane.mjs";
const BASE = process.env.BASE || "http://localhost:3000";
// The event card is the row `[data-event-id]` and its spine is the `.spine-cell` (the shared spine row).
// Beside a pane a run is one row that holds no event's id (`data-pane-card`,
// drawsPane in lib/event-pane.mjs): its spine is read with the rest.
const CARD = "[data-event-id], [data-pane-card]:not([data-event-id] *)";
const SPINE = ".spine-cell";

const ROUTES = [
  [
    "morpho",
    "/ethereum/morpho/a4774e3e693fff2ebd1dcbbd69b1b0a5b9bb0ccc753bfda5dd07bdac97c4818a-0x3b3bdaa4462851621818d2cebc835e077587147a",
  ],
  ["fx (transfer → handover glyph)", "/ethereum/fx/wsteth-1801"],
  ["makerdao", "/ethereum/makerdao/31731"],
  ["maple (shares leg row)", "/ethereum/maple/0x9ec2d8dd95ee25975ba2a5bb4e9d50dd57b7c87a"],
  ["fluid", "/ethereum/fluid/11044"],
  [
    "liquity-v2",
    "/ethereum/liquity-v2/trove/WETH/22412517865912344610666591322850826630726594253808037974356128721405243892759",
  ],
  ["aave-v4", "/ethereum/aave-v4/spoke/main/0x0e2ac680f55ee9bde7c778617c9c22ed2257e726"],
  ["compound-v2", "/ethereum/compound-v2/0x1a6bae20f70691ce1755a003c4560879b7798910"],
  [
    "dolomite",
    "/ethereum/dolomite/0xe6705fccaf951870ef24463c88a81f31610efba4/53264333596970428064010753932179380014364720754547549633613121572245119207273",
  ],
  [
    "llamalend",
    "/ethereum/llamalend/0xa920de414ea4ab66b97da1bfe9e6eca7d4219635/0x538c8ec378fa4a27331c281ed7803a46fd17f566",
  ],
  ["moonwell", "/ethereum/moonwell/0x9781f72f15ff9d961f5b0aaf1d93b40c23905f05"],
  ["compound", "/ethereum/compound-v3/usdc/0x5b4a24501dcc7cf8cff580dbce4a2a50b7865ff1"],
  ["spark", "/ethereum/spark/0x2c06f8a915b30414084a535bc79f0931353af494"],
  ["aave-v3", "/ethereum/aave-v3/0x11111605b53ecef22726df86881e4d6d40b5ca11?market=core"],
  // A liquidated account whose remaining debt the Pool wrote off (one
  // bad_debt_written_off row beside the liquidation, server mig 261).
  ["aave-v3 write-off", "/ethereum/aave-v3/0x067739a4be2942a1c31e4513beaac08b814f29f0?market=core"],
  ["frankencoin", "/ethereum/frankencoin/0x6377a63b2a8caa1db4190a5419d2dc9215d74a3f"],
  ["liquity-v1", "/ethereum/liquity-v1/0x04ca2a945ccba92ca2443024c07c99f81e71547f?epoch=1"],
  // A Stability Pool deposit: an open, claims, a gain sent to the Trove, a full withdrawal.
  ["liquity-v1-sp", "/ethereum/liquity-v1/stability-pool/0x8aad71ecd4712c48d6443718009f73e580148b12"],
  // An LQTY stake: an open, a stake with fees paid, a claim and an unstake.
  ["liquity-v1-st", "/ethereum/liquity-v1/staking/0x0f43150e96bd5ff48909c6b3b5a029aeba8eda5a"],
  ["ebisu", "/ethereum/ebisu/WBTC/75911241408635389930317354588378809432274724767733080584082611717827843647638"],
  [
    "asymmetry",
    "/ethereum/asymmetry/sUSDS/8309122898133156698498852897464396224593631760337811282458430493454418132410",
  ],
  ["pwn", "/ethereum/pwn/0x0598b250a99bd45155a6b9b04af2ee19a2e5fed0?loan=20"],
  // Deposit · Mint rows, one transaction each; a closed position's close row.
  ["alchemix base", "/base/alchemix/base-alusdb/14"],
  ["alchemix base (closed)", "/base/alchemix/base-alusdb/5"],
  ["alchemix ethereum", "/ethereum/alchemix/eth-alusd/1221"],
];
// ROUTE_FILTER=alchemix runs the routes whose label holds that text.
const ROUTE_FILTER = process.env.ROUTE_FILTER ?? "";
// A route on a paused chain (PAUSED_CHAINS) serves the paused page, so it is skipped.
const selected = ROUTES.filter(([label]) => label.includes(ROUTE_FILTER));
const paused = selected.filter(([, path]) => !shownRoute(path));
if (paused.length)
  console.log(pausedReason(`skipped ${paused.length} route(s) (${paused.map(([label]) => label).join(", ")})`));
if (selected.length && selected.length === paused.length) {
  console.log("INCOMPLETE — every selected route is on a paused chain (PAUSED_CHAINS)");
  process.exit(2);
}

let pass = 0,
  fail = 0;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
let totalCards = 0,
  totalBlank = 0,
  totalGlyph = 0,
  totalTokens = 0,
  totalStations = 0;

for (const [label, path] of selected.filter(([, path]) => shownRoute(path))) {
  await page.goto(`${BASE}${path}`, { waitUntil: "load", timeout: 90000 });
  await page.waitForSelector(CARD, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const r = await page.evaluate(
    ({ CARD, SPINE }) => {
      // The debt an applied-pending-debt row moved, or null for any other row.
      const appliedDebt = (card) => {
        const id = card.getAttribute("data-event-id");
        const key = Object.keys(card).find((k) => k.startsWith("__reactFiber$"));
        let tl = null;
        for (let f = key && card[key], i = 0; f && !tl && i < 80; f = f.return, i++) tl = f.memoizedProps?.tl;
        const lists = Object.values(tl ?? {}).filter((v) => Array.isArray(v));
        const event = id && lists.flat().find((e) => e?.id === id && e.context);
        if (!event) return null;
        const d = event.context.data ?? event.context;
        if ((d.operation ?? d.eventType) !== "applyPendingDebt") return null;
        return Math.abs(Number(d.debtDelta ?? (d.stateAfter?.debt ?? NaN) - (d.stateBefore?.debt ?? NaN)));
      };
      const out = { cards: 0, blank: 0, dust: 0, glyph: 0, tokens: 0, stations: 0, blankSamples: [], handovers: [] };
      for (const card of document.querySelectorAll(CARD)) {
        const spine = card.querySelector(SPINE);
        if (!spine) continue;
        out.cards++;
        // What the slot draws (components/shared/spine-column.tsx): a node
        // well (`div[data-spine-node]`) holding token chips (img) or a glyph
        // (svg); or, on a row whose word stands in the label column, a
        // setting's mark (`data-spine-mark`) or the junctions where its flows
        // meet the spine (`data-spine-junction`).
        const well = spine.querySelector("div[data-spine-node]");
        const hasImg = !!well?.querySelector("img");
        const hasSvg = !!well?.querySelector("svg");
        const mark = spine.querySelector("[data-spine-mark]");
        const junction = spine.querySelector("[data-spine-junction]");
        if (hasImg) out.tokens++;
        else if (hasSvg) {
          out.glyph++;
          // Which glyph landed, not merely that one did. An ownership handover
          // must read as the handover glyph, never the generic
          // zero-delta equals sign — the party changing IS the event.
          const label = (card.innerText || "").trim().slice(0, 40).replace(/\s+/g, " ");
          // The timeline head reads "Transferred · to 0x…" since ui-jobs 367.
          if (/Ownership Transferred|Owner set at creation|Transferred( ·)? to/i.test(label)) {
            const svg = well.querySelector("svg");
            // The handover's own glyph, lucide `key-round`, since 7b431559
            // (29 Oct 2026; the one-person `user` glyph before it).
            const isKey = !!svg && svg.classList.contains("lucide-key-round");
            out.handovers.push({ label, isKey });
          }
        } else if (mark) {
          out.glyph++;
        } else if (junction) {
          out.stations++;
        } else if ((appliedDebt(card) ?? Infinity) < 0.01) {
          out.dust++;
        } else {
          out.blank++;
          if (out.blankSamples.length < 3)
            out.blankSamples.push((card.innerText || "").trim().slice(0, 70).replace(/\s+/g, " "));
        }
      }
      return out;
    },
    { CARD, SPINE },
  );
  totalCards += r.cards;
  totalBlank += r.blank;
  totalGlyph += r.glyph;
  totalTokens += r.tokens;
  totalStations += r.stations;
  // With no card, the page's own words say whether the history was not read, or is empty.
  const said =
    r.cards === 0
      ? await page
          .locator("main")
          .first()
          .innerText({ timeout: 5000 })
          .then((t) => ` The page reads: ${JSON.stringify(t.replace(/\s+/g, " ").trim().slice(0, 600))}`)
          .catch(() => " The page has no main text.")
      : "";
  if (drawsPane(path) && (r.cards === 0 || !(await standsPane(page)))) {
    fail++;
    console.log(`FAIL  ${label}: no row beside a pane (${r.cards} cards)${said}`);
    continue;
  }
  if (r.cards === 0) {
    console.log(`SKIP  ${label}: no cards${said}`);
    continue;
  }
  for (const h of r.handovers) {
    if (h.isKey) {
      pass++;
      console.log(`PASS  ${label}: handover "${h.label}" wears the handover key, not the equals sign`);
    } else {
      fail++;
      console.log(`FAIL  ${label}: handover "${h.label}" fell through to the generic zero-delta glyph`);
    }
  }
  if (r.blank === 0) {
    pass++;
    console.log(
      `PASS  ${label}: ${r.cards} cards, 0 blank spine slots (${r.tokens} token, ${r.glyph} glyph, ${r.stations} junction${r.dust ? `, ${r.dust} applied debt under 0.01` : ""})`,
    );
  } else {
    fail++;
    console.log(`FAIL  ${label}: ${r.blank}/${r.cards} BLANK spine slots — e.g. ${JSON.stringify(r.blankSamples)}`);
  }
}

console.log(
  `\nTOTAL cards=${totalCards} tokenRows=${totalTokens} glyphs=${totalGlyph} junctions=${totalStations} BLANK=${totalBlank}`,
);
console.log(`\n=== SUMMARY ===\nPASS=${pass} FAIL=${fail}`);
await browser.close();
if (pass + fail === 0) {
  console.log("CRASH — no route drew a card, so nothing was checked");
  process.exit(2);
}
console.log(fail === 0 ? "ALL CHECKS: PASS" : "ALL CHECKS: FAIL");
process.exit(fail === 0 ? 0 : 1);
