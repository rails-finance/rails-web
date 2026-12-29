// A position swap an Aave V3 position made through CoW or ParaSwap draws
// ONE card: the kind's participle on the head ("Swapped collateral", "Swapped
// debt", "Repaid with collateral", "Withdrew and swapped", "Supplied from a
// swap"), a swap mark on the spine, and "via CoW
// Protocol" or "via ParaSwap" with the venue's mark. The mark sits on the node where both legs stayed in the position,
// and on the flow (a badge on the withdrawn reserve) for a withdraw and swap. The two legs it
// merges never draw their own "to/from CoW" rows, and on the adapter
// route the one-order contract that owned the Trade is never a party. A ParaSwap
// swap's leftover row (a repay or supply back) draws no row of its own either: it
// nets into its leg (D4). rails-ops TO-DO-ui-jobs §15 is the build; the pairing is
// server migs 243, 245, 247 and 248 and the merge is lib/sources/api/aave-v3-timeline.ts.
//
// Fixtures are pinned by the chain facts that make them swaps, not by counts of
// other events (every wallet is live). Each names its TRANSACTION. The page opens
// on an account's newest rows, and a gap row under them reads the older ones, 60
// rows to a press (components/shared/timeline-gap-row.tsx): a wallet that keeps
// acting sinks its old swap below them, so the script presses the gap until the
// transaction's row is drawn, before anything is read. A swap is never put in a
// group of like events, so its row stands alone wherever it is. The budget is 12
// reads an account and 30 a run, one browser /api request and one server read
// each, the reads the page makes by itself near a gap among them. An account
// that reaches either is NOT CHECKED.
//
// The fixtures:
//   0x81dbec…ad5a tx 0x8a01f2c1…7614 (block 25,971,859): aUSDC → aWETH, permit route
//   0xfe28…5820  tx 0xc2596fc8…078d (block 25,963,602) and a second CoW swap ten
//     blocks from it: both legs of each against GPv2Settlement, permit route
//   0x682ef9…1a88 tx 0x9be7bbcd…d8d8 (block 25,925,650): aUSDC to the order's proxy
//     0xd46c…be79, wstETH supplied on the owner's behalf, adapter route
//   0x56b8a8…6ac1 tx 0xaf0a493a…21c3 (block 25,925,584): debt swap, USDC repaid and
//     WETH borrowed by the order's proxy 0x4545…84d8
//   0xfa356e…95fc tx 0xa3ac83ba…7a6d (block 25,925,977): repay with collateral,
//     aWBTC to the order's proxy 0x51c1…a689, which repaid USDT
//   0xbc8c…3dc4  tx 0x061ae6a7…4d33 (block 25,967,823): withdraw and swap, aEthWETH
//     to GPv2Settlement under the wallet's own order, which bought 1,345.10 USDT
//   0x650e…ee14  tx 0xff98b829…ce9d (block 25,934,997): supply from a swap, the wallet's
//     own order sold 527.237082 USDT for 0.2113 aEthWETH, sent to the position
//   0xb466…f3ff  tx 0x087968de…b520 (block 25,950,831): ParaSwap debt swap, repay
//     16,152.98 EURC, borrow 18,801.83 USDC and 37.53 USDC repaid back, all by
//     ParaSwapDebtSwapAdapterV3GHO 0xd785…b442; the card reads 18,764.31 USDC
//   0xf083…d1d7  tx 0x6e28d6e4…d11a: ParaSwap repay with collateral, 18,749 aWBTC sat
//     sent and 61 supplied back, 14.632443 USDC repaid
//   0xe72b…abcc8 tx 0xa1eee65b…cbd4: ParaSwap collateral swap, aUSDT for USDC
//   0xf6b7…9589  tx 0x803c61bc…47b4 (block 25,425,436): ParaSwap withdraw and swap,
//     913,365 aWBTC sat to ParaSwapWithdrawSwapAdapter 0x78f8…20e0, whose Swapped
//     log bought 0.338803 WETH for the wallet (server mig 254)
//
// Run with the dev server up:
//   BASE=http://localhost:3000 node scripts/verify/verify-swap-cards.mjs

import { chromium } from "./lib/browser.mjs";
import { BASE } from "./lib/host.mjs";
import { openFigureTab, openPaneTab, paneBody, selectRow } from "./lib/event-pane.mjs";
import { readBack } from "./lib/reach-row.mjs";
import { notChecked, passExit } from "./lib/shown-chains.mjs";
// CoW's chip draws its mono glyph (data-party-icon="glyph:cow"), no image.
const COW_ICON = "glyph:cow";
const COW_VENUE = { text: "via CoW", icon: COW_ICON };
const PARASWAP_VENUE = { text: "via ParaSwap", icon: "/icons/protocols/paraswap.png" };
const VENUES = [COW_VENUE, PARASWAP_VENUE];
const SWAP_NODE = '[role="img"][aria-label="Swap"]';
// The head's participle (rails-ops decision 0045, "Ruled since"), read off the
// card's T1 alone: the old nouns ("Collateral swap") on the head are a failure.
const KIND_LABEL = /Swapped collateral|Swapped debt|Repaid with collateral|Withdrew and swapped|Supplied from a swap/;

const FIXTURES = [
  {
    label: "aave-v3 core 0x81dbec (permit route)",
    path: "/ethereum/aave-v3/0x81dbec9d661cdbe17650a6cbb9098ccf3eabad5a?market=core",
    tx: "0x8a01f2c1",
    minCards: 1,
    kind: "Swapped collateral",
  },
  {
    label: "aave-v3 core 0xfe28 (two permit swaps)",
    path: "/ethereum/aave-v3/0xfe28854b855ab09a47adbd893a5f580cdffc5820?market=core",
    tx: "0xc2596fc8",
    minCards: 2,
    kind: "Swapped collateral",
  },
  {
    label: "aave-v3 core 0x682ef9 (adapter route)",
    path: "/ethereum/aave-v3/0x682ef980b9732fc7606d2632339fe2d8fedf1a88?market=core",
    tx: "0x9be7bbcd",
    minCards: 1,
    kind: "Swapped collateral",
    // The per-order proxy that owned the Trade: never named on the page.
    neverNamed: "0xd46c",
  },
  {
    label: "aave-v3 core 0x56b8a8 (debt swap)",
    path: "/ethereum/aave-v3/0x56b8a8dfae36edd33df91606fe4ece49e4d76ac1?market=core",
    tx: "0xaf0a493a",
    minCards: 1,
    kind: "Swapped debt",
    axis: "debt",
    neverNamed: "0x4545",
  },
  {
    label: "aave-v3 core 0xfa356e (repay with collateral)",
    path: "/ethereum/aave-v3/0xfa356e93d17a5d80dc1d64e3d181009e594295fc?market=core",
    tx: "0xa3ac83ba",
    minCards: 1,
    kind: "Repaid with collateral",
    axis: "mixed",
    neverNamed: "0x51c1",
  },
  {
    label: "aave-v3 core 0xbc8c (withdraw and swap)",
    path: "/ethereum/aave-v3/0xbc8c609e7df8658dc9c494434058e6389fef3dc4?market=core",
    tx: "0x061ae6a7",
    minCards: 1,
    kind: "Withdrew and swapped",
    mark: "flow",
  },
  {
    label: "aave-v3 core 0x650e (supply from a swap)",
    path: "/ethereum/aave-v3/0x650e0262d165bcfcbd6fb78cedf083089bcbee14?market=core",
    tx: "0xff98b829",
    minCards: 1,
    kind: "Supplied from a swap",
    mark: "flow",
  },
  {
    label: "aave-v3 core 0xb466 (ParaSwap debt swap, leftover repaid back)",
    path: "/ethereum/aave-v3/0xb466d8e3e4873b43730950911fc1a7a19603ff3e?market=core",
    tx: "0x087968de",
    minCards: 1,
    kind: "Swapped debt",
    axis: "debt",
    venue: PARASWAP_VENUE,
    // D4: the open card's Debt side (decision 0042) stands at $18,773 before
    // the swap and ends at the net $18,762 (the gross borrow alone would end
    // at $18.8K). With the breakdown on, the borrow row at its gross
    // ("Borrowed to fund the swap") and the leftover as its own "Returned
    // unused" row stand under the sheet; with it off, neither does. The
    // balances are the exact ones read when the card opens (rails-ops
    // TO-DO-ui-jobs §19), so the account beneath them shows too.
    readsWhenOpen: [
      /Before this event\b.{0,60}?\$18,773\b/,
      /After this event\b.{0,60}?\$18,762\b/,
      "Borrowed to fund the swap 18,802",
      "Returned unused 37.528",
      "Health factor",
    ],
    grossLegs: ["Borrowed to fund the swap", "Returned unused"],
  },
  {
    label: "aave-v3 core 0xf0838f (ParaSwap repay with collateral, leftover supplied back)",
    path: "/ethereum/aave-v3/0xf0838f0fb5daaf808cf1ebad6c09460e1701d1d7?market=core",
    tx: "0x6e28d6e4",
    minCards: 1,
    kind: "Repaid with collateral",
    axis: "mixed",
    venue: PARASWAP_VENUE,
  },
  {
    label: "aave-v3 core 0xe72b71 (ParaSwap collateral swap)",
    path: "/ethereum/aave-v3/0xe72b71f97a4ceb0077e468054b788163e72abcc8?market=core",
    tx: "0xa1eee65b",
    minCards: 1,
    kind: "Swapped collateral",
    venue: PARASWAP_VENUE,
  },
  {
    label: "aave-v3 core 0xf6b75b (ParaSwap withdraw and swap)",
    path: "/ethereum/aave-v3/0xf6b75b0475d09e4a92e4316185c383d74a9d9589?market=core",
    tx: "0x803c61bc",
    minCards: 1,
    kind: "Withdrew and swapped",
    venue: PARASWAP_VENUE,
    mark: "flow",
    // The bought WETH has no position row: it reads from the adapter's Swapped
    // log, as a line under the sheet. The WBTC it sold is the Collateral side's
    // event row, exact, interest to the block included: the row states the
    // withdrawal's own change (−0.00913 WBTC, −$548 at the block's price) and
    // the side's $38 after it; there is no "Last event" line (item 330's
    // balance-sheet T2, read 2026-10-20). Still borrowable shows the account
    // figures drew.
    readsWhenOpen: [
      /Withdraw and swap WBTC → WETH\b.{0,80}?−\$548\b/,
      /After this event\b.{0,60}?\$38\b/,
      // The bought line's figure, then the exact one a screen reader has, then
      // the token.
      /Bought\s*0\.339\s*0\.3388\d*\s*WETH\b/,
      "Still borrowable",
    ],
  },
];

/** Reads of older events allowed for one fixture, each of 60 rows, and for the
 *  run. A read the page makes by itself near a gap counts too. */
const READS_MAX = 12;
const RUN_READS_MAX = 30;

/** Is the fixture's transaction drawn? The row's `data-event-id` is Aave V3's
 *  own event key, `action:contract:txHash:logIndex`, so the hash is in it. */
const rowDrawn = (page, tx) =>
  page.evaluate(
    (t) =>
      [...document.querySelectorAll("[data-event-id]")].some((e) =>
        (e.getAttribute("data-event-id") ?? "").includes(t),
      ),
    tx,
  );

const only = process.env.FIXTURES ? new RegExp(process.env.FIXTURES) : null;
let pass = 0;
let fail = 0;
const ok = (msg) => {
  pass++;
  console.log(`PASS  ${msg}`);
};
const bad = (msg) => {
  fail++;
  console.log(`FAIL  ${msg}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
let olderReads = 0;
page.on("request", (r) => {
  if (new URL(r.url()).pathname.endsWith("/timeline/place")) olderReads++;
});

for (const fx of FIXTURES) {
  if (only && !only.test(fx.label)) continue;
  let read;
  try {
    await page.goto(`${BASE}${fx.path}`, { waitUntil: "load", timeout: 120000 });
    await page.waitForSelector("[data-event-id]", { timeout: 90000 }).catch(() => null);
    await page.waitForTimeout(1500);
    const back = await readBack(page, () => rowDrawn(page, fx.tx), {
      reads: Math.min(READS_MAX, Math.max(0, RUN_READS_MAX - olderReads)),
      spent: () => olderReads,
    });
    const said = `${back.reads} read${back.reads === 1 ? "" : "s"} of older events`;
    if (back.found) ok(`${fx.label}: ${fx.tx}… is drawn (${said})`);
    else if (back.spent) {
      const limit = olderReads >= RUN_READS_MAX ? `the run's ${RUN_READS_MAX}` : `an account's ${READS_MAX}`;
      notChecked(fx.label, `${limit} reads of older events are spent, ${said} on this account; ${back.why}`);
      continue;
    } else bad(`${fx.label}: ${fx.tx}… is drawn by no row after ${said}: ${back.why}`);
    // A page on a build without the merge draws the two legs instead and never
    // shows a swap node, which is the failure to catch.
    await page.waitForSelector(SWAP_NODE, { timeout: 15000 }).catch(() => null);
    await page.waitForTimeout(500);
    read = await page.evaluate(
      ({ swapNode, kindLabel, neverNamed, tx }) => {
        const chipsIn = (root) =>
          [...root.querySelectorAll("span.text-rb-500")]
            .filter((s) => /^(to|from|via|by)$/.test((s.textContent || "").trim()))
            .map((p) => {
              const chip = p.parentElement;
              const icon = chip.querySelector("[data-party-icon]");
              return {
                prefix: (p.textContent || "").trim(),
                text: (chip.textContent || "").replace(/\s+/g, " ").trim(),
                eventId: chip.closest("[data-event-id]")?.getAttribute("data-event-id") ?? "",
                icon: icon
                  ? icon.tagName === "IMG"
                    ? new URL(icon.getAttribute("src"), location.href).pathname
                    : icon.getAttribute("data-party-icon")
                  : null,
              };
            });
        // A card is the nearest ancestor of a swap node that holds exactly one
        // swap node and at least one party chip: the spine column and the header
        // are sibling subtrees of the same card.
        const cards = [...document.querySelectorAll(swapNode)].map((node) => {
          let el = node.parentElement;
          while (el && !(el.querySelectorAll(swapNode).length === 1 && chipsIn(el).length > 0)) el = el.parentElement;
          if (!el || el.querySelectorAll(swapNode).length !== 1) return null;
          return {
            chips: chipsIn(el),
            label:
              ((el.querySelector('[data-anatomy~="T1"]')?.textContent || "").match(new RegExp(kindLabel)) || [])[0] ??
              null,
            mark: node.getAttribute("data-swap-mark"),
            // rails-ops TO-DO-ui-jobs §19: the node glyph's axis hues, the legs stacked beside it, and
            // no disc behind it.
            axis: node.getAttribute("data-swap-axis"),
            legs: [...el.querySelectorAll("[data-swap-legs] > span")].map((l) => (l.textContent || "").trim()),
            filled: getComputedStyle(node).backgroundColor !== "rgba(0, 0, 0, 0)",
            text: (el.textContent || "").replace(/\s+/g, " ").trim(),
          };
        });
        const pageChips = chipsIn(document);
        return {
          cards,
          // The fixture's own transaction: the wallets are live, and a later
          // transaction of theirs that the merge does not pair (2026-10-02: five
          // small ParaSwap rows beside a supply by the adapter) is a different
          // finding from "this fixture's legs still draw their own rows".
          cowTransferChips: pageChips
            .filter((c) => c.eventId.includes(tx))
            .filter((c) => /^(to|from)\s*(CoW|ParaSwap .*adapter)$/.test(c.text))
            .map((c) => c.text),
          // Rendered text only: the page's serialized payload (a <script>) carries
          // the Trade's owner as data, which names nobody to a reader.
          named: neverNamed ? (document.body.innerText || "").toLowerCase().includes(neverNamed) : false,
        };
      },
      { swapNode: SWAP_NODE, kindLabel: KIND_LABEL.source, neverNamed: fx.neverNamed ?? null, tx: fx.tx },
    );
  } catch (err) {
    bad(`${fx.label}: threw during the run — ${err && err.message}`);
    continue;
  }

  const cards = read.cards.filter(Boolean);
  if (cards.length < fx.minCards) {
    bad(`${fx.label}: ${cards.length} swap card(s) drawn, expected at least ${fx.minCards}`);
  } else {
    ok(`${fx.label}: ${cards.length} swap card(s) drawn`);
  }
  if (read.cards.length !== cards.length) bad(`${fx.label}: a swap node sits outside any card with a party chip`);

  cards.forEach((card, i) => {
    const via = card.chips.filter((c) => c.prefix === "via");
    const others = card.chips.filter((c) => c.prefix !== "via");
    if (!card.label) bad(`${fx.label}: card ${i + 1} reads no swap kind`);
    const venueText = via.length === 1 ? via[0].text.replace(/^via\s*/, "via ") : null;
    const venue = VENUES.find((v) => v.text === venueText);
    card.venue = venue ?? null;
    if (!venue) {
      bad(`${fx.label}: card ${i + 1} venue chip is ${via.map((c) => c.text).join(" | ") || "absent"}`);
    } else if (via[0].icon !== venue.icon) {
      bad(`${fx.label}: card ${i + 1} venue chip mark is ${via[0].icon ?? "none"}, expected ${venue.icon}`);
    } else if (others.length > 0) {
      bad(`${fx.label}: card ${i + 1} also carries ${others.map((c) => c.text).join(" | ")}`);
    } else {
      ok(`${fx.label}: card ${i + 1} reads "${card.label}" ${venue.text} with its mark, no other party`);
    }
  });
  // The fixture's own kind is drawn at its own venue.
  const wantVenue = fx.venue ?? COW_VENUE;
  if (cards.some((c) => c.label === fx.kind && c.venue === wantVenue))
    ok(`${fx.label}: a "${fx.kind}" card reads ${wantVenue.text}`);
  else bad(`${fx.label}: no "${fx.kind}" card reads ${wantVenue.text}`);
  // The fixture's own kind wears its mark where the grammar puts it: the node
  // for a swap that stayed in the position, the flow for a withdraw and swap.
  const want = fx.mark ?? "node";
  const own = cards.filter((c) => c.label === fx.kind);
  if (own.length && own.every((c) => c.mark === want))
    ok(`${fx.label}: each "${fx.kind}" card wears the swap mark on the ${want}`);
  else if (own.length)
    bad(
      `${fx.label}: a "${fx.kind}" card's swap mark is on the ${own.map((c) => c.mark ?? "none").join(", ")}, expected ${want}`,
    );
  // rails-ops TO-DO-ui-jobs §19: a node swap draws a bare glyph in its axis hues, with both legs,
  // amounts and all, beside it.
  if (want === "node" && own.length) {
    const wantAxis = fx.axis ?? "supply";
    if (own.every((c) => c.axis === wantAxis)) ok(`${fx.label}: each "${fx.kind}" glyph reads the ${wantAxis} axis`);
    else
      bad(
        `${fx.label}: a "${fx.kind}" glyph reads ${own.map((c) => c.axis ?? "none").join(", ")}, expected ${wantAxis}`,
      );
    if (own.every((c) => c.legs.length === 2 && c.legs.every((t) => /\d/.test(t))))
      ok(`${fx.label}: each "${fx.kind}" node carries its two legs (${own[0].legs.join(" | ")})`);
    else bad(`${fx.label}: a "${fx.kind}" node's legs read ${own.map((c) => `[${c.legs.join(" | ")}]`).join(", ")}`);
    if (own.some((c) => c.filled)) bad(`${fx.label}: a "${fx.kind}" swap node still has a filled disc`);
    else ok(`${fx.label}: no "${fx.kind}" swap node has a filled disc`);
  }
  if (fx.readsWhenOpen) {
    const reads = (t, want) => (want instanceof RegExp ? want.test(t) : t.includes(want));
    const wanted = fx.readsWhenOpen.map(String).join(" and ");
    // The fixture's own transaction, not whichever card of that kind the page
    // drew first: a press can put a second one above it.
    const candidates = page
      .locator(`[data-event-id*="${fx.tx}"]`)
      .filter({ hasText: fx.kind })
      .filter({ hasText: wantVenue.text.replace(/^via /, "") });
    const n = Math.min(await candidates.count(), 5);
    const opened = [];
    const ids = await candidates.evaluateAll((els) => els.map((e) => e.getAttribute("data-event-id") ?? ""));
    for (const id of ids.slice(0, n)) {
      // The event's sheet stands in the pane's Figures tab, drawn for the row
      // selected: closed under Overview, a part and its breakdown under each
      // tab after it. The tab chosen holds from the event before.
      if (!(await selectRow(page, id)) || !(await openPaneTab(page, "figures"))) continue;
      if (!(await openFigureTab(page, "overview"))) continue;
      const body = paneBody(page, "figures", id);
      // The balances are read when the tab opens: wait for that answer, not for
      // text the pane draws before it.
      await body
        .locator('[data-position-state="ready"], [data-position-state="unavailable"]')
        .first()
        .waitFor({ state: "attached", timeout: 60000 })
        .catch(() => {});
      const textOf = async () => ((await body.innerText().catch(() => "")) || "").replace(/\s+/g, " ");
      // A swap's gross legs stand only with the breakdown on (decision 0042,
      // the 15 Oct ruling): read Overview, then the tabs after it.
      const read = [await textOf()];
      if (fx.grossLegs) {
        const shown = fx.grossLegs.filter((g) => read[0].includes(g));
        if (shown.length === 0) ok(`${fx.label}: under Overview no gross leg stands`);
        else bad(`${fx.label}: under Overview ${shown.join(" and ")} stand`);
      }
      for (const tab of ["collateral", "debt", "risk"]) if (await openFigureTab(page, tab)) read.push(await textOf());
      opened.push(read.join(" "));
    }
    if (opened.some((t) => fx.readsWhenOpen.every((want) => reads(t, want))))
      ok(`${fx.label}: an open "${fx.kind}" card reads ${wanted}`);
    else
      bad(
        `${fx.label}: no open "${fx.kind}" card reads ${wanted} (opened ${n}; missing ${fx.readsWhenOpen
          .filter((want) => !opened.some((t) => reads(t, want)))
          .map(String)
          .join(
            ", ",
          )}: ${opened.map((t) => [t.slice(0, 600), ...(t.match(/Bought.{0,60}/g) ?? [])].join(" … ")).join(" | ") || "none"})`,
      );
    if (opened.some((t) => t.includes("Position state isn’t available")))
      bad(`${fx.label}: an open "${fx.kind}" card says its position state isn't available`);
  }
  if (cards.some((c) => c.label === fx.kind)) ok(`${fx.label}: a card reads "${fx.kind}"`);
  else
    bad(
      `${fx.label}: no card reads "${fx.kind}" (read: ${[...new Set(cards.map((c) => c.label))].join(", ") || "none"})`,
    );

  if (read.cowTransferChips.length > 0) {
    bad(`${fx.label}: a swap leg still draws its own row (${read.cowTransferChips.join(" | ")})`);
  } else {
    ok(`${fx.label}: no leg draws its own "to/from CoW" row`);
  }
  if (fx.neverNamed) {
    if (read.named) bad(`${fx.label}: the order's adapter ${fx.neverNamed}… is named on the page`);
    else ok(`${fx.label}: the order's adapter ${fx.neverNamed}… is never named`);
  }
}

await browser.close();
console.log(`${olderReads} read(s) of older events in all, ${RUN_READS_MAX} allowed`);
console.log(`\n=== ${pass} passed, ${fail} failed ===`);
if (pass + fail === 0 && passExit(pass) === 0) {
  console.log("No checks ran — a verdict over zero checks is not a pass.");
  process.exit(1);
}
process.exit(fail === 0 ? passExit(pass) : 1);
