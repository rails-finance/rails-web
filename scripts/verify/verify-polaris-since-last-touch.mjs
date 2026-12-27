// Polaris: what moved since the CDP's last event, and the identity that lets
// its two causes be stated as facts.
// ---------------------------------------------------------------------------
// The overview's tips carry it: Equity's gives the change, the part the pETH
// price made and the part that has built up; "Not recorded yet" lists the
// built-up parts in the stablecoin; the Collateral and Debt headlines list them
// in each side's own unit. The claim under test is
//
//   price     = coll at the event × (previewPrice now − previewPrice then)
//   built up  = (mrColl + bcGain) × price now − interest − mrDebt + stables
//   price + built up  ==  (entireColl × price now − entireDebt)
//                         − (coll × price then − debt)
//
// rebuilt here from the raw chain read and log rows of the page's saved samples
// (lib/polaris-samples.mjs). It proves:
//   1. The identity closes to 1e-9 of the equity on every open sample.
//   2. Each tip states the rebuilt figures: the change, its two causes, one
//      line per built-up part, largest first, dust left out, and each headline's
//      parts from the recorded amount, the gas escrow after the collateral's.
//   3. The window opens at the CDP's last event: the receipts name that event's
//      block and its own price, and the bonding curve and ETH/USD at both ends.
//   4. No verdict: the tips carry no "%", "profit", "P&L" or "return", and no
//      figure in them is red or green.
//   5. A CDP with no live read, or closed, states no window, and no box of its
//      own stands on the timeline.
//   6. The export says the same sentence with the same figures.
//   7. Live: usdp/70, whose one event is its opening, says "since it opened".
//      No sample has a single event.
//
// Run:  BASE=http://localhost:3000 node scripts/verify/verify-polaris-since-last-touch.mjs
//       PARTS=fixtures  the samples alone; PARTS=live  the live check alone

import { chromium } from "./lib/browser.mjs";
import { copyPositionMarkdown } from "./lib/copy-position.mjs";
import { hostFetch } from "./lib/host.mjs";
import { formatCompact } from "./lib/house-format.mjs";
import {
  figure,
  figuresOf,
  headline,
  inPart,
  openSample,
  pageText,
  polarisSample,
  readFigure,
  receiptOf,
  sampleContext,
  signedAmount,
  wad,
} from "./lib/polaris-samples.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3000").replace(/\/$/, "");

let failures = 0;
let checked = 0;
const check = (name, cond, detail = "") => {
  checked++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
  return cond;
};

const DUST = 1e-9;
/** The contract's fixedGasComp, held apart from the collateral. */
const GAS_ESCROW = "0.0375 pETH";
const CHANGE = "Change since the last event";
const CHANGE_OPEN = "Change since it opened";
/** The built-up parts' names under "Not recorded yet". */
const PART = {
  psm: "Share of the market's trades",
  reward: "Reward",
  interest: "Interest",
  stabilityGain: "Stability gain",
};
const WINDOW_WORDS = /since (its|the) last event|since it(s open| opened)|what has built up/i;
/** The export's price grain: three places under 1, two under 100, whole above. */
const priceText = (p) =>
  p < 1 ? p.toFixed(3) : p < 100 ? p.toFixed(2) : p.toLocaleString("en-US", { maximumFractionDigits: 0 });
/** A tip's figures as "label value" lines, in their order. */
const lines = (f) => (f ? f.order.map((l) => `${l} ${f.tip[l]}`) : []);
const same = (got, want) => got.join("|") === want.join("|");

console.log("Polaris: what moved since the last event, in the overview's tips\n");
console.log(`BASE ${BASE}\n`);
const browser = await chromium.launch();

if (inPart("fixtures")) {
  const ctx = await sampleContext(browser);

  for (const name of ["sample", "gold", "settled", "below", "owed"]) {
    const s = polarisSample(name);
    const f = figuresOf(s);
    const { chain, stable } = s;
    const total = f.fromPrice + f.pending;

    // ── 1. the identity ──────────────────────────────────────────────────────
    const delta = f.equity - f.equityThen;
    const residual = Math.abs(total - delta);
    check(
      `1. ${name}: the price's part and what has built up equal the change in equity`,
      residual <= Math.abs(f.equity) * 1e-9 && Math.abs(f.fromPrice) > 0 && Math.abs(f.pending) > 0,
      `${f.fromPrice.toFixed(4)} + ${f.pending.toFixed(4)} = ${total.toFixed(4)} vs ${delta.toFixed(4)} (residual ${residual.toExponential(2)})`,
    );

    // ── 2. the tips ──────────────────────────────────────────────────────────
    const page = await openSample(ctx, s);
    const equity = await readFigure(page, figure("Equity"));
    const wantEquity = [
      `${CHANGE} ${signedAmount(total, stable)}`,
      `From the pETH price ${signedAmount(f.fromPrice, stable)}`,
      `From what has built up ${signedAmount(f.pending, stable)}`,
    ];
    check(
      `2a. ${name}: Equity's tip states the change and its two causes`,
      same(lines(equity).slice(1), wantEquity) &&
        /Its change since the last event compares the market's pETH price then with the price now\./.test(equity.words),
      lines(equity).slice(1).join(" · "),
    );
    const pending = await readFigure(page, figure("Not recorded yet"));
    const wantParts = Object.entries(f.legs)
      .filter(([, v]) => Math.abs(v) > DUST)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .map(([k, v]) => `${PART[k]} ${signedAmount(v, stable)}`);
    check(
      `2b. ${name}: "Not recorded yet" lists each built-up part, largest first`,
      wantParts.length > 0 && same(lines(pending), wantParts),
      `${lines(pending).join(" · ")}${same(lines(pending), wantParts) ? "" : ` (want ${wantParts.join(" · ")})`}`,
    );
    // Each side's parts in its own unit: from the recorded amount to the headline.
    const side = (recorded, parts, unit) => [
      `At the last event ${formatCompact(wad(recorded))} ${unit}`,
      ...parts
        .filter(([, raw]) => BigInt(raw) !== 0n)
        .map(([l, raw, by = 1]) => `${l} ${signedAmount(wad(raw) * by, unit)}`),
    ];
    const coll = await readFigure(page, headline("collateral"));
    const wantColl = side(
      chain.recordedCollRaw,
      [
        ["Share of the market's trades since", chain.mintRedeemCollChangeRaw],
        ["Reward since", chain.bcTokenGainRaw],
      ],
      "pETH",
    ).concat(`Set apart until it closes ${GAS_ESCROW}`);
    const debt = await readFigure(page, headline("debt"));
    const wantDebt = side(
      chain.recordedDebtRaw,
      [
        ["Interest since", chain.accruedInterestRaw],
        ["Stability gain since", chain.accruedStablesRaw, -1],
        ["Share of the market's trades since", chain.mintRedeemDebtChangeRaw],
      ],
      stable,
    );
    check(
      `2c. ${name}: the Collateral and Debt tips go from the recorded amount through each part`,
      same(lines(coll), wantColl) && same(lines(debt), wantDebt),
      `${lines(coll).join(" · ")} / ${lines(debt).join(" · ")}`,
    );

    // ── 4. no verdict ────────────────────────────────────────────────────────
    const said = [equity, pending, coll, debt].map((x) => `${x?.words} ${lines(x).join(" ")}`).join(" ");
    const verdict = /%|profit|P&L|\bPNL\b|\breturn\b|gain\/loss/i.exec(said);
    check(`4a. ${name}: the tips state no percentage and no verdict`, verdict == null, verdict?.[0] ?? "");
    const trigger = page.locator(`${figure("Equity")} [data-reveal-tip]`).first();
    await trigger.locator('> [aria-hidden="true"]').first().click();
    const list = page.locator(`${figure("Equity")} [data-first-view-tip-figures]`).first();
    await list.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    const inks = await list
      .locator("span")
      .evaluateAll((els) =>
        els.map((el) => {
          // Through a canvas, so any colour space reads as red, green and blue.
          const c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
          c.fillStyle = getComputedStyle(el).color;
          c.fillRect(0, 0, 1, 1);
          return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
        }),
      )
      .catch(() => []);
    const judged = inks.filter(([r, g, b]) => (r > g + 60 && r > b + 60) || (g > r + 60 && g > b + 60));
    check(
      `4b. ${name}: no figure in Equity's tip is red or green`,
      inks.length > 0 && judged.length === 0,
      `${inks.length} read${judged.length ? `, ${judged.join(" / ")}` : ""}`,
    );
    await trigger.locator('> [aria-hidden="true"]').first().click();

    // ── 6. the export ────────────────────────────────────────────────────────
    const md = await copyPositionMarkdown(page);
    const block = Number(f.last.block_number).toLocaleString("en-US");
    const wantSentence = [
      "## Since its last event",
      `Since its last event at block ${block}, the feed moved pETH from ${priceText(f.priceThen)} to ${priceText(f.price)} ${stable}, worth ${signedAmount(f.fromPrice, stable)} `,
      `the protocol added ${signedAmount(f.pending, stable)} (`,
      `together ${signedAmount(total, stable)}, the whole change in its equity`,
      ...Object.values(f.legs)
        .filter((v) => Math.abs(v) > DUST)
        .map((v) => signedAmount(v, stable)),
    ];
    const section = md.slice(md.indexOf("## Since its last event")).split("\n## ")[0];
    const missing = wantSentence.filter((w) => !section.includes(w));
    check(
      `6. ${name}: the export states the window at block ${block} with the same figures`,
      missing.length === 0,
      missing.join(" · "),
    );

    // ── 3. the receipts' ends ────────────────────────────────────────────────
    if (name === "sample" || name === "gold") {
      const feed = (await receiptOf(page, figure("Equity"), "From the pETH price")) ?? "";
      // In full, as a receipt gives an input: 15 significant digits.
      const at = (raw) => Number(wad(raw).toPrecision(15)).toLocaleString("en-US", { maximumFractionDigits: 18 });
      const pair = (then, now) => `${at(then)} → ${at(now)}`;
      const wants = {
        "the event's block": `at the end of block ${block}`,
        "the event's price": String(Number(f.priceThen.toPrecision(12))).slice(0, 12),
        "the read's block": `at block ${chain.blockNumber.toLocaleString("en-US")}`,
        "the bonding curve at both ends": pair(f.last.curve_raw, chain.price.curveRaw),
        "ETH/USD at both ends": pair(f.last.eth_usd_raw, chain.price.ethUsdRaw),
      };
      const plain = feed.replace(/,(?=\d{3}\.)/g, "");
      const unsaid = Object.entries(wants).filter(([, w]) => !feed.includes(w) && !plain.includes(w));
      check(
        `3a. ${name}: the price's receipt opens at the last event's block and price, and gives both ends`,
        unsaid.length === 0,
        unsaid.map(([k, w]) => `${k}: ${w}`).join("; ") || Object.values(wants).join(" · "),
      );
      const whole = (await receiptOf(page, figure("Equity"), CHANGE)) ?? "";
      check(
        `3b. ${name}: the change's receipt gives the equity at the event and now`,
        [f.equityThen, f.equity].every((v) => whole.replace(/,/g, "").includes(v.toFixed(3).slice(0, -1))),
        `${f.equityThen.toFixed(2)} and ${f.equity.toFixed(2)}`,
      );
    }
    await page.close();
  }

  // ── 5. no window ───────────────────────────────────────────────────────────
  // Silence, never a dash: the words are on the page nowhere but in the tips
  // that name what a missing read leaves out.
  for (const name of ["unread", "repaid", "liquidated"]) {
    const s = polarisSample(name);
    const page = await openSample(ctx, s);
    const equity = await readFigure(page, figure("Equity"));
    const pending = await readFigure(page, figure("Not recorded yet"));
    const listed = [...lines(equity), ...lines(pending)];
    const text = (await pageText(page)).replace(
      /The live read did not answer(\. The amounts leave out|, so what has built up since is not in it)[^.]*\./g,
      "",
    );
    const word = WINDOW_WORDS.exec(text);
    const md = await copyPositionMarkdown(page);
    check(
      `5a. ${name}: no change since the last event is stated, on the page or in the export`,
      listed.length === 0 && word == null && !/## Since its/.test(md),
      `${listed.join(" · ")}${word ? ` says "${word[0]}"` : ""}`,
    );
    await page.close();
  }
  {
    const page = await openSample(ctx, polarisSample("sample"));
    await page.locator("[data-event-id]").first().waitFor({ state: "attached", timeout: 60000 });
    const box = await page.locator("[data-live-window]").count();
    check("5b. sample: no live window stands over the timeline", box === 0, `${box} drawn`);
    await page.close();
  }
  await ctx.close();
}

// ── 7. live: the window from the opening ─────────────────────────────────────
if (inPart("live")) {
  const api = async (p) => {
    const res = await hostFetch(`${BASE}${p}`);
    if (!res.ok) throw new Error(`${res.status} ${p}`);
    return res.json();
  };
  const tl = await api("/api/polaris/timeline?deployment=sepolia-2026-08&market=usdp&id=70");
  const chain = await api("/api/chain/polaris/position?deployment=sepolia-2026-08&market=usdp&id=70");
  const own = tl.events.filter((e) => e.context?.data?.eventType && e.context.data.eventType !== "transfer");
  if (
    check(
      "7a. live: usdp/70 is open and its one event is its opening (precondition)",
      own.length === 1 && chain.isOpen && chain.price != null,
      `${own.length} events, isOpen ${chain.isOpen}`,
    )
  ) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1400 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/sepolia/polaris/usdp/70`, { waitUntil: "domcontentloaded", timeout: 180000 });
    const equity = await readFigure(page, figure("Equity"));
    check(
      `7b. live: Equity's tip says "${CHANGE_OPEN}", in its line and its words`,
      equity != null &&
        CHANGE_OPEN in equity.tip &&
        !(CHANGE in equity.tip) &&
        /Its change since the opening compares/.test(equity.words),
      `${equity?.words} · ${lines(equity).join(" · ")}`,
    );
    const md = await copyPositionMarkdown(page);
    check(
      '7c. live: the export says "Since its open" in its heading and its sentence',
      /## Since its open/.test(md) && /Since its open at block/.test(md) && !/Since its last event/.test(md),
    );
    await context.close();
  }
}

await browser.close();

console.log(
  failures
    ? `\n${failures} CHECK(S) FAILED of ${checked}`
    : `\nALL ${checked} CHECKS PASS — what moved since the last event holds as an identity`,
);
process.exit(failures ? 1 : 0);
