#!/usr/bin/env node
// verify-sky-savings — the Sky Savings explorer against the sUSDS contract and
// the api, for three holders: the largest by value, a small one, and a mixed
// one (deposits, a withdrawal, transfers both ways, referral codes).
//
//   A. Chain, at the api's sealed block: balanceOf(holder) equals the page's
//      shares, convertToAssets(shares) its worth, convertToAssets(1e27) the
//      share price — each to the wei.
//   B. The ledger: interest earned = worth + USDS out − USDS in; where the page
//      holds the whole history, the signed shares of every row add up to the
//      balance and each row's balance-after follows from the one before.
//   C. The pages: a pane stands beside the timeline (at 390px the event view, shut); the overview's balance
//      and interest earned carry the api's exact figures, the rate is the
//      api's, the pane's Chart draws one bar, every referral code is on its
//      row, the listing opens on the largest holder, and the rate history lists
//      every change. The words: the summary says what the position holds and
//      earned, or what rounding left, that Sky governance can change the rate
//      at any block, and the block the contract was checked at; the page
//      draws no Full breakdown; the figures of the position today in full each name USDS, carry
//      the api's in, out, worth and interest, and add up (worth + out − in =
//      interest; the bar's length = worth + out); every figure in the bar's
//      panel sum is in dollars; the balancing item reads "Interest earned" at
//      every stop, the last stop states the overview's block, and at 390px
//      consecutive Savings Rate changes draw as one row that counts them.
//   D. The receipts (newcomer round 3): the share price's receipt carries
//      every operand its formula names (chi and rho read at the sealed block,
//      rpow over them reproduces convertToAssets(1e27) to the wei), no Sky
//      receipt shows the "Untraced input" caution, a scaling line writes its
//      power of ten as 10¹⁸, the summary's block opens the receipt "Block
//      checked", and the Sent and Received explanations say who keeps the
//      interest earned before the transfer.
//
// Repointed 2026-10-23 (ui-jobs 432): a rate run row's spoken name opens with
// "Market note, " since 403.
//
// Run: BASE=http://localhost:3916 node scripts/verify/verify-sky-savings.mjs
// Needs ALCHEMY_URL, RAILS_API_URL and API_BEARER_TOKEN in .env.local (read,
// never printed).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, parseAbi } from "viem";
import { mainnet } from "viem/chains";
import { chromium } from "./lib/browser.mjs";
import { openMore } from "./lib/more.mjs";
import {
  FLOWS,
  OVERVIEW_ONLY,
  PANE,
  PANE_ROW,
  STANDING,
  closeEventView,
  openHeldPanel,
  openPaneTab,
  openStanding,
  paneBody,
  selectRow,
  settledDate,
  viewIs,
} from "./lib/event-pane.mjs";
import { armInspector } from "./lib/prov-inspector.mjs";
import { BASE } from "./lib/host.mjs";
import { drawWholeList, restoreNearRows } from "../lib/timeline-draw.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(ROOT, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      let v = l.slice(i + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      return [l.slice(0, i).trim(), v];
    }),
);
// A value already set in the environment (run-all's cache lanes) wins; the file is the fallback.
for (const [k, v] of Object.entries(process.env)) if (v) env[k] = v;
for (const k of ["ALCHEMY_URL", "RAILS_API_URL", "API_BEARER_TOKEN"])
  if (!env[k]) throw new Error(`need ${k} in .env.local`);
const scrub = (e) =>
  String(e?.shortMessage ?? e?.message ?? e)
    .replace(/https?:\/\/\S+/g, "<endpoint>")
    .slice(0, 160);

const SUSDS = "0xa3931d71877c0e7a3148cb7eb4463524fec27fbd";
const HOLDERS = {
  top: "0x176f3dab24a159341c0509bb36b833e7fdd0a132",
  small: "0xb5df363a682478ec9f01f6718513c9bc9e12e2c8",
  mixed: "0xef42cf85be6adf3081ada73af87e27996046fe63",
};
const abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function convertToAssets(uint256) view returns (uint256)",
  "function chi() view returns (uint192)",
  "function rho() view returns (uint64)",
  "function ssr() view returns (uint256)",
]);

/** SUsds._rpow: x^n at 27 decimals, each step rounded half up. */
const rpow = (x, n) => {
  let z = n % 2n === 0n ? RAY : x;
  const half = RAY / 2n;
  for (n /= 2n; n > 0n; n /= 2n) {
    x = (x * x + half) / RAY;
    if (n % 2n === 1n) z = (z * x + half) / RAY;
  }
  return z;
};
const RAY = 10n ** 27n;
const client = createPublicClient({ chain: mainnet, transport: http(env.ALCHEMY_URL) });

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` — ${detail}`}`);
  return ok;
};

const api = async (p) => {
  const res = await fetch(`${env.RAILS_API_URL}/api/sky-savings${p}`, {
    headers: { Authorization: `Bearer ${env.API_BEARER_TOKEN}` },
  });
  if (!res.ok) throw new Error(`api ${p.split("?")[0]}: ${res.status}`);
  return res.json();
};

/** A raw 18-decimal integer as its exact decimal (the page's data-prov-exact). */
const exact = (raw, places = 18) => {
  let s = BigInt(raw) < 0n ? (-BigInt(raw)).toString() : BigInt(raw).toString();
  const neg = BigInt(raw) < 0n;
  s = s.padStart(places + 1, "0");
  const out = `${s.slice(0, -places)}.${s.slice(-places)}`.replace(/\.?0+$/, "");
  return (neg ? "-" : "") + out;
};

/** A figure in the page's compact form, "151.2M" (one decimal with K, M, B
 *  since ec1c6496, two below), and half a unit of its last shown place. */
const FIG = "([\\d.,]+[KMBT]?)";
const num = (t) => {
  const m = /^([\d.,]+)([KMBT]?)$/.exec(t ?? "");
  if (!m) return NaN;
  return Number(m[1].replace(/,/g, "")) * { "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2]];
};
const halfUnit = (shown) => {
  const place = /[KMBT]$/.test(shown) ? { K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[shown.slice(-1)] : 1;
  const decimals = (/\.(\d+)/.exec(shown)?.[1] ?? "").length;
  return 0.5 * 10 ** -decimals * place;
};
const near = (shown, v) => Math.abs(num(shown) - v) <= halfUnit(shown) + 1e-9;
const units = (raw) => Number(BigInt(raw)) / 1e18;
const grouped = (n) => Number(n).toLocaleString("en-US");

const positions = {};
for (const [name, holder] of Object.entries(HOLDERS)) {
  const pos = await api(`/position/${holder}`);
  positions[name] = pos;
  check(`${name}: the gate passed`, pos.gate?.ok === true);
  const block = BigInt(pos.asOf.block);
  const p = pos.data;

  // ── A. chain at the sealed block ──
  try {
    const [bal, worth, chi] = await Promise.all([
      client.readContract({ address: SUSDS, abi, functionName: "balanceOf", args: [holder], blockNumber: block }),
      client.readContract({
        address: SUSDS,
        abi,
        functionName: "convertToAssets",
        args: [BigInt(p.shares.raw)],
        blockNumber: block,
      }),
      client.readContract({ address: SUSDS, abi, functionName: "convertToAssets", args: [RAY], blockNumber: block }),
    ]);
    check(`${name}: balanceOf at ${block} = shares`, bal.toString() === p.shares.raw, `${bal} vs ${p.shares.raw}`);
    check(`${name}: convertToAssets(shares) = worth`, worth.toString() === p.value.raw, `${worth} vs ${p.value.raw}`);
    check(`${name}: convertToAssets(1e27) = chi`, chi.toString() === pos.asOf.chi, `${chi} vs ${pos.asOf.chi}`);
    if (name === "mixed") {
      const [stored, rho, ssr, blk] = await Promise.all([
        client.readContract({ address: SUSDS, abi, functionName: "chi", blockNumber: block }),
        client.readContract({ address: SUSDS, abi, functionName: "rho", blockNumber: block }),
        client.readContract({ address: SUSDS, abi, functionName: "ssr", blockNumber: block }),
        client.getBlock({ blockNumber: block }),
      ]);
      const grown = blk.timestamp > rho ? (rpow(ssr, blk.timestamp - rho) * stored) / RAY : stored;
      check(
        "share price receipt: rpow(ssr, t − rho) × chi ÷ 10^27 = convertToAssets(1e27)",
        grown === chi,
        `${grown} vs ${chi}`,
      );
      check("share price receipt: ssr() is the api's ssr", ssr.toString() === pos.asOf.ssr, `${ssr}`);
    }
  } catch (e) {
    check(`${name}: chain reads at the sealed block`, false, scrub(e));
  }

  // ── B. the ledger ──
  const earned = BigInt(p.value.raw) + BigInt(p.usdsOut.raw) - BigInt(p.usdsIn.raw);
  check(`${name}: earned = worth + out − in`, earned.toString() === p.earned.raw, `${earned} vs ${p.earned.raw}`);
  const tl = await api(`/position/${holder}/timeline?limit=1000&order=asc`);
  if (tl.pagination.total <= 1000) {
    let shares = 0n;
    let chained = true;
    for (const e of tl.data.events) {
      const c = e.context.data;
      shares += BigInt(c.sharesDelta);
      if (shares.toString() !== c.sharesAfter) chained = false;
    }
    check(`${name}: every row's balance-after follows from the one before`, chained);
    check(`${name}: the rows add up to the balance`, shares.toString() === p.shares.raw);
  }
  positions[name].events = tl.data.events;
}

const mixedCodes = positions.mixed.events
  .map((e) => e.context.data.referral)
  .filter((r) => r != null)
  .sort((a, b) => a - b);
check("mixed: the api states its referral codes", mixedCodes.length >= 2, JSON.stringify(mixedCodes));

// ── C. the pages ──
const rates = await api(`/rates`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
  try {
    localStorage.setItem("rails-flows-view-v1", "full");
  } catch {}
});
/** The check of the shares against the contract, in the overview's More. */
const CHECKED = "[data-figure='sky-checked']";
for (const [name, holder] of Object.entries(HOLDERS)) {
  const pos = positions[name];
  await page.goto(`${BASE}/ethereum/sky-savings/${holder}`, { waitUntil: "networkidle", timeout: 120000 });
  // Every check below reads the page with a pane: one without it fails here.
  if (!check(`${name} page: a pane stands beside the timeline`, (await page.locator(`${PANE}:visible`).count()) === 1))
    continue;
  const got = await page.evaluate(
    (FLOWS) => ({
      shares: document
        .querySelector('[data-first-view-figure="Balance"]:not([data-event-pane] *) [data-prov-symbol="sUSDS"]')
        ?.getAttribute("data-prov-exact"),
      usds: [
        ...document.querySelectorAll(
          '[data-first-view-headline="earned"]:not([data-event-pane] *) [data-prov-symbol="USDS"]',
        ),
      ].map((e) => e.getAttribute("data-prov-exact")),
      text: document.body.innerText,
      head: document.querySelector("[data-position-heading]")?.innerText ?? "",
      // Its last word may be the button that opens the position today in full.
      summary: [...(document.querySelector("[data-first-view-summary]")?.childNodes ?? [])]
        .map((n) => {
          const kept = n.cloneNode(true);
          if (kept.matches?.("button")) return "";
          kept.querySelectorAll?.("button").forEach((b) => b.remove());
          return kept.textContent;
        })
        .join("")
        .replace(/\s+/g, " ")
        .trim(),
      // The info bar's block, whichever reading it shows, or its bare number.
      block:
        document.querySelector("[data-first-view-foot] [data-read-block]")?.getAttribute("data-read-block") ??
        (document.querySelector("[data-first-view-foot]")?.innerText ?? "").split("\n")[0].replaceAll(",", "").trim(),
      last: document.querySelector(`${FLOWS} [data-flow-strip]`)?.getAttribute("aria-valuetext") ?? "",
      gate: document.querySelector("[data-sky-gate]") != null,
      // A lone change is one row; a run's row counts its changes (ui-jobs 399).
      rateMarkers:
        [...document.querySelectorAll('[data-market-note^="vault-terms:savings-rate:"]')].filter(
          (e) => !e.closest("[data-market-note-run]"),
        ).length +
        [...document.querySelectorAll("[data-market-note-run] [data-group-count]")].reduce(
          (n, e) => n + Number(e.getAttribute("data-group-count")),
          0,
        ),
    }),
    FLOWS,
  );
  check(`${name} page: no refusal while the gate passes`, !got.gate);
  check(`${name} page: states the sealed block`, got.block === String(pos.asOf.block), got.block);
  check(`${name} page: balance is the api's exact shares`, got.shares === exact(pos.data.shares.raw), `${got.shares}`);
  check(
    `${name} page: interest earned is the api's exact figure`,
    got.usds.includes(exact(pos.data.earned.raw)),
    `${got.usds.join(", ")}`,
  );
  const rate = `${(Number(pos.asOf.ssrAnnual) * 100).toFixed(2)}%`;
  check(`${name} page: Savings Rate ${rate}`, got.text.includes(rate));
  // The bars stand in the pane's Chart tab, over the charts.
  check(`${name} page: the pane's Chart tab opens`, await openPaneTab(page, "chart"));
  const flows = await page.evaluate((FLOWS) => {
    const labels = [...document.querySelectorAll(`${FLOWS} [aria-label]`)];
    return {
      bars: labels
        .filter((b) => b.getAttribute("role") === "img")
        .map((b) => b.getAttribute("aria-label"))
        .filter((l) => /, of .* (that came in|owed in all);/.test(l)),
      saved: labels.some((e) => /^Balance: .* still saved, of /.test(e.getAttribute("aria-label"))),
    };
  }, FLOWS);
  check(`${name} page: Lifetime flows draw one bar`, flows.bars.length === 1, `${flows.bars.length} bars`);
  check(`${name} page: the bar reads Balance`, flows.bars[0]?.startsWith("Balance:"), `${flows.bars[0]}`);
  check(`${name} page: the solid segment reads still saved`, flows.saved);
  // Every Savings Rate change from the first event to the page's block is
  // drawn, the ones after the last event in the timeline's head.
  const changes = rates.data.ssr.filter(
    (r) => r.blockNumber > pos.data.activity.firstBlock && r.blockNumber <= pos.asOf.block,
  ).length;
  if (pos.data.activity.events <= 1000)
    check(
      `${name} page: every rate change since the first event is drawn`,
      got.rateMarkers === changes,
      `${got.rateMarkers} of ${changes}`,
    );
  if (name === "mixed")
    for (const code of mixedCodes)
      check(`mixed page: referral ${code} on its row`, got.text.includes(`Referral ${code}`));

  // The words (newcomer round 2). More states the block the gate
  // checked; the population counts are the listing's, at its own block.
  const open = pos.data.status === "open";
  const below = BigInt(pos.data.earned.raw) < 0n;
  const said = new RegExp(
    "^" +
      [
        open ? `This position holds ${FIG} sUSDS, worth ${FIG} USDS\\.` : "This position holds no sUSDS now\\.",
        below
          ? "Rounding leaves its interest just below 0 USDS\\."
          : open
            ? `It has earned (<?[\\d.,]+[KMBT]?) USDS of interest, at a Savings Rate of ${rate} a year now\\.`
            : "It earned (<?[\\d.,]+[KMBT]?) USDS of interest\\.",
        ...(open
          ? [
              below
                ? `The Savings Rate is ${rate} a year now, and Sky governance can change it at any block\\.`
                : "Sky governance can change the rate at any block\\.",
            ]
          : []),
      ].join(" ") +
      "$",
  ).exec(got.summary);
  check(`${name} page: the summary says what it holds, earned and can change`, said != null, got.summary);
  await openMore(page);
  const moreSays = await page
    .locator(CHECKED)
    .first()
    .innerText({ timeout: 5000 })
    .then((t) => t.replace(/\s+/g, " "))
    .catch(() => "");
  check(
    `${name} page: More's block is the one the gate checked`,
    moreSays.includes(`checked against the contract at block ${grouped(pos.gate.block)}`),
    `"${moreSays}" vs ${grouped(pos.gate.block)}`,
  );
  if (said && open)
    check(
      `${name} page: the summary's balance and worth are the api's`,
      near(said[1], units(pos.data.shares.raw)) && near(said[2], units(pos.data.value.raw)),
      `${said[1]}, ${said[2]}`,
    );
  check(`${name} page: no population count`, !/addresses that ever held/.test(got.text));
  check(
    `${name} page: the overview's heading names Sky and sUSDS`,
    /\bSky\b/.test(got.head) && /\bsUSDS\b/.test(got.head),
    got.head,
  );
  check(`${name} page: no "exactly" in the copy`, !/\bexactly\b/.test(got.text));
  if (open)
    check(
      `${name} page: the last stop is the overview's block`,
      got.last === `At block ${grouped(pos.asOf.block)}`,
      got.last,
    );
  check(
    `${name} page: no Full breakdown is drawn`,
    (await page.getByRole("button", { name: /Full breakdown/ }).count()) === 0,
  );
  // The bar's sum closes each segment's panel: click the first segment, read
  // it, and close the panel with Escape.
  const lineAt = async () => {
    await page.locator(`${PANE} [data-flow-side="collateral"] [data-flow-seg]`).first().click();
    const sum = page.locator('[data-flow-tip-sum="collateral"]');
    await sum.waitFor({ timeout: 5000 });
    const text = await sum.innerText();
    await page.keyboard.press("Escape");
    await sum.waitFor({ state: "detached", timeout: 5000 });
    return text;
  };
  // The position today in full (lib/sky-savings/flows-explanation.tsx), under
  // the overview once shown.
  check(`${name} page: the position today in full opens`, await openStanding(page));
  const prose = ((await page.locator(STANDING).first().textContent()) ?? "").replace(/\s+/g, " ");
  const inOut = prose.match(new RegExp(`${FIG} USDS came in.*? and ${FIG} USDS left\\.`));
  const held = prose.match(new RegExp(`${FIG} USDS is still held\\.`));
  const earnedM = prose.match(new RegExp(`The difference, ${FIG} USDS, is the interest earned`));
  const length = prose.match(new RegExp(`what is still held plus what left, ${FIG} USDS`));
  // Units: each sentence that states a figure states it in USDS.
  const unitless = [
    [/came in/, inOut],
    [/is still held\./, held],
    [/is the interest earned/, earnedM],
    [/what is still held plus what left/, length],
  ].filter(([said, m]) => said.test(prose) && !m);
  check(
    `${name} page: every figure of the position today in full names USDS`,
    unitless.length === 0 && inOut != null,
    unitless.map(([r]) => String(r)).join("; ") || prose.slice(0, 160),
  );
  // The api's figures, within half a unit of the last place shown.
  if (inOut) {
    check(
      `${name} page: in the position today in full, the in is the api's`,
      near(inOut[1], units(pos.data.usdsIn.raw)),
      inOut[1],
    );
    check(
      `${name} page: in the position today in full, the out is the api's`,
      near(inOut[2], units(pos.data.usdsOut.raw)),
      inOut[2],
    );
  }
  if (held && pos.data.value)
    check(
      `${name} page: in the position today in full, the worth is the api's`,
      near(held[1], units(pos.data.value.raw)),
      held[1],
    );
  if (earnedM && pos.data.earned)
    check(
      `${name} page: in the position today in full, the interest is the api's`,
      near(earnedM[1], units(pos.data.earned.raw)),
      earnedM[1],
    );
  if (inOut && held && earnedM) {
    // The shown figures add up within their rounding: worth + out − in = interest.
    const slack = [inOut[1], inOut[2], held[1], earnedM[1]].map(halfUnit).reduce((a, b) => a + b, 0);
    const gap = num(held[1]) + num(inOut[2]) - num(inOut[1]) - num(earnedM[1]);
    check(
      `${name} page: the position today in full adds up: worth + out − in = interest`,
      Math.abs(gap) <= slack + 1e-9,
      `${gap}`,
    );
  }
  if (length && held && inOut)
    check(
      `${name} page: the bar's length is worth + out`,
      near(length[1], units(pos.data.value.raw) + units(pos.data.usdsOut.raw)),
      length[1],
    );
  // The bar's sum: every figure in dollars.
  // The total's label names its date ("Held today (30 Sep '26)"), which is no figure.
  const line = (await lineAt()).replace(/\s+/g, " ").replace(/\d{1,2} [A-Z][a-z]{2} '\d{2}/g, "");
  const bare = [...line.matchAll(/(?:^|[^$\d.,])([\d][\d.,]*[KMBT]?)(?![\d.,KMBT%])/g)].map((m) => m[1]);
  check(`${name} page: every figure in the bar's sum is in dollars`, /\$/.test(line) && bare.length === 0, line);
  const stops = [await lineAt()];
  await page.locator('[data-flow-step="back"]').click();
  // The list glides to the row, and the bars follow it.
  await settledDate(page);
  stops.push(await lineAt());
  check(
    `${name} page: the balancing item reads Interest earned at the last stop and the event before`,
    stops.every((z) => /interest earned/i.test(z) && !/market move|price change/i.test(z)),
    stops.map((z) => z.replace(/\s+/g, " ").slice(0, 160)).join(" || "),
  );
}

// Consecutive Savings Rate changes draw as one group row that counts them
// (ui-jobs 399), at 390px as at every width.
{
  const phone = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await phone.addInitScript(() => {
    try {
      localStorage.setItem("rails-flows-view-v1", "full");
    } catch {}
  });
  const pos = positions.small;
  await phone.goto(`${BASE}/ethereum/sky-savings/${HOLDERS.small}`, { waitUntil: "networkidle", timeout: 120000 });
  check(
    "small page at 390: the pane is the event view, shut",
    (await phone.locator(PANE).count()) === 1 && (await viewIs(phone, "shut")),
  );
  const got = await phone.evaluate(() => ({
    runs: [...document.querySelectorAll("[data-market-note-run]")].map((e) => ({
      n: Number(e.querySelector("[data-group-count]")?.getAttribute("data-group-count") ?? 0),
      text: e.querySelector(':is([role="button"], [data-spine-toggle])[aria-label]')?.getAttribute("aria-label") ?? "",
    })),
    single: [...document.querySelectorAll('[data-market-note^="vault-terms:savings-rate:"]')].filter(
      (e) => !e.closest("[data-market-note-run]"),
    ).length,
    width: document.documentElement.scrollWidth,
  }));
  const changes = rates.data.ssr.filter(
    (r) => r.blockNumber > pos.data.activity.firstBlock && r.blockNumber <= pos.asOf.block,
  ).length;
  const inRuns = got.runs.reduce((a, r) => a + r.n, 0);
  check("small page at 390: rate changes draw as run rows", got.runs.length > 0, JSON.stringify(got.runs));
  check(
    "small page at 390: every rate change is in a run or its own row",
    inRuns + got.single === changes,
    `${inRuns} in runs + ${got.single} rows of ${changes}`,
  );
  check(
    "small page at 390: each run row names its count",
    got.runs.length > 0 &&
      got.runs.every(
        (r) => r.n >= 2 && new RegExp(`^Market note, Savings rate (rose|fell|changed), ${r.n} changes, `).test(r.text),
      ),
    JSON.stringify(got.runs),
  );
  check("small page at 390: no horizontal overflow", got.width <= 390, `${got.width}`);
  check(
    "small page at 390: the panel's button opens the event view on its chart, and Close shuts it",
    (await openPaneTab(phone, "chart")) && (await viewIs(phone, "open")) && (await closeEventView(phone)),
  );
  await phone.close();
}

const top = await api(`/positions?sortBy=value&limit=1`);
await page.goto(`${BASE}/ethereum/sky-savings`, { waitUntil: "networkidle", timeout: 120000 });
const firstHref = await page.evaluate(
  () => [...document.querySelectorAll("a[href^='/ethereum/sky-savings/0x']")].map((a) => a.getAttribute("href"))[0],
);
check(
  "listing opens on the largest holder by value",
  firstHref === `/ethereum/sky-savings/${top.data[0].holder}`,
  firstHref,
);

await page.goto(`${BASE}/ethereum/sky-savings/rates`, { waitUntil: "networkidle", timeout: 120000 });
const rows = await page.evaluate(() =>
  document.querySelector("[data-sky-rate-history]")?.getAttribute("data-sky-rate-history"),
);
check("rate history lists every change", rows === String(rates.data.ssr.length), `${rows} vs ${rates.data.ssr.length}`);

// ── D. the receipts and the transfer explanations (mixed holder) ──
{
  const pos = positions.mixed;
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p2.addInitScript(() => {
    try {
      localStorage.setItem("rails-flows-view-v1", "full");
    } catch {}
  });
  await p2.goto(`${BASE}/ethereum/sky-savings/${HOLDERS.mixed}`, { waitUntil: "networkidle", timeout: 120000 });
  // Each event's explanation and figures, read in the pane as its row is
  // selected. A rate change's row is no event of the holder's. Beside a pane a
  // long list draws only the rows near the window, so it is drawn whole for
  // the ids, and Sync goes back off for the selects that follow.
  // A list not drawn whole gives a part of the ids: the checks on them fail.
  const whole = await drawWholeList(p2).catch((e) => ({
    synced: false,
    complete: false,
    error: e.message.split("\n")[0],
  }));
  check(
    "mixed page: the list draws whole for the ids",
    whole.complete === true,
    whole.error ?? `${whole.drawn} of ${whole.loaded} rows`,
  );
  const ids = await p2.evaluate(
    (ROW) =>
      [...document.querySelectorAll("[data-event-id]")]
        .filter((e) => e.querySelector(ROW))
        .map((e) => e.dataset.eventId),
    PANE_ROW,
  );
  await restoreNearRows(p2, whole.synced).catch(() => {});
  const said = { explanation: [], figures: [] };
  for (const tab of ["explanation", "figures"]) {
    for (const id of ids) {
      if (!(await openPaneTab(p2, tab, { timeout: 5000 })) || !(await selectRow(p2, id))) continue;
      const body = paneBody(p2, tab, id);
      await body.waitFor({ timeout: 5000 }).catch(() => {});
      const t = ((await body.innerText().catch(() => "")) ?? "").trim();
      if (t) said[tab].push(t);
    }
    check(
      `mixed page: the pane draws every event's ${tab}`,
      whole.complete === true && ids.length > 0 && said[tab].length === ids.length,
      `${said[tab].length} of ${ids.length}`,
    );
  }
  const text = [...said.explanation, ...said.figures].join("\n");
  check(
    "mixed page: a Received row says the sender keeps what the shares earned",
    text.includes(
      "The sender keeps the interest the shares earned while it held them, and from then on they earn for this address.",
    ),
  );
  check(
    "mixed page: a Sent row says this address keeps what the shares earned",
    text.includes(
      "This address keeps the interest the shares earned while it held them, and from then on they earn for the recipient.",
    ),
  );
  check(
    'mixed page: an explanation counts interest "since the first event"',
    /Interest earned since the first event/.test(text) && !/Interest earned to date/.test(text),
  );
  // Learn more: the selected event's, with its explanation, and the flows',
  // in the position today in full.
  const learn = async (part) => {
    await p2
      .locator(part)
      .first()
      .locator('button[aria-label="Learn more"]')
      .first()
      .click({ timeout: 5000 })
      .catch(() => {});
    const dialog = p2.locator('[role="dialog"][aria-modal="true"]:not([inert])').first();
    const t = await dialog.innerText({ timeout: 5000 }).catch(() => "");
    await p2.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
    return t;
  };
  await openPaneTab(p2, "explanation", { timeout: 5000 });
  const eventModal = await learn(`${PANE} [data-pane-slot="explanation"]`);
  check(
    "learn more: the event's says how its kind works",
    /How depositing into Savings USDS works|How withdrawing from Savings USDS works|Why a transfer carries value/.test(
      eventModal,
    ),
    eventModal.slice(0, 120),
  );
  await openStanding(p2, { timeout: 10_000 });
  const flowsModal = await learn(STANDING);
  check(
    "learn more: the flows' says how to read them",
    flowsModal.includes("Reading lifetime flows for Sky Savings"),
    flowsModal.slice(0, 120),
  );
  // The contract's names the receipts use (lib/sky-savings/provenance.ts).
  const TERMS = ["chi", "rho", "ssr", "drip"];
  const undefinedTerms = TERMS.filter((t) => !flowsModal.includes(`Term: ${t}`));
  check(
    "learn more: the flows' defines the contract's names a receipt uses",
    undefinedTerms.length === 0,
    undefinedTerms.join(", "),
  );
  // Armed from the profile menu's switch (ui-jobs 625), page-wide; the
  // receipts are opened a section at a time: the overview, then in the
  // pane's Chart tab the charts and the panel the bar's held segment opens.
  check("mixed page: the inspector arms", await armInspector(p2));
  const opened = {};
  const untraced = [];
  let scaling = null;
  let share = null;
  let checked = null;
  const SECTIONS = {
    overview: `:is([data-first-view-headlines], [data-first-view-summary], [data-first-view-figure])${OVERVIEW_ONLY} span.prov-locate-box`,
    more: `${CHECKED} span.prov-locate-box`,
    chart: `${PANE} [data-pane-charts] span.prov-locate-box:not([data-pane-flows] *)`,
    flows: "[data-flow-panel] span.prov-locate-box",
  };
  // In the middle of the window, clear of the pane's tabs and foot. A figure
  // another one on the chart stands over is opened by key, as a reader without
  // a pointer does. One the page redrew while it was looked at is left.
  const pressReceipt = async (box) => {
    await box
      .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }), null, { timeout: 5000 })
      .catch(() => {});
    await p2.waitForTimeout(100);
    const at = await box.boundingBox({ timeout: 2000 }).catch(() => null);
    if (!at) return;
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    const clear = await box
      .evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), [x, y], { timeout: 2000 })
      .catch(() => false);
    if (clear) await p2.mouse.click(x, y);
    else await box.press("Enter", { timeout: 5000 }).catch(() => {});
  };
  const openIn = async (section) => {
    opened[section] = 0;
    const boxes = p2.locator(SECTIONS[section]);
    const nb = await boxes.count();
    for (let i = 0; i < nb; i++) {
      const bx = boxes.nth(i);
      if (!(await bx.isVisible())) continue;
      await pressReceipt(bx);
      const pop = await p2.waitForSelector(".prov-inspect-pop", { timeout: 5000 }).catch(() => null);
      if (!pop) continue;
      const t = await pop.innerText();
      opened[section]++;
      // "Untraced input" is drawn in development alone; the words after it are what a reader sees.
      if (/Untraced input|the page does not hold/.test(t)) untraced.push(t.split("\n")[0]);
      if (!scaling && /dividing by/.test(t)) scaling = t.match(/dividing by (\S+)/)[1];
      if (/^Block checked\n/.test(t)) checked = t;
      if (!share && /^Share price\n[\d.]+ USDS/.test(t)) share = t;
      await p2.keyboard.press("Escape");
      await p2.waitForTimeout(80);
    }
  };
  await openIn("overview");
  await openMore(p2);
  await openIn("more");
  await openPaneTab(p2, "chart", { timeout: 5000 });
  // The chart's figures are drawn after the tab opens.
  await p2.waitForSelector(SECTIONS.chart, { timeout: 15_000 }).catch(() => {});
  await openIn("chart");
  await openHeldPanel(p2, "collateral");
  await openIn("flows");
  check(
    `mixed page: no receipt says the page lacks what it adds (${JSON.stringify(opened)} opened)`,
    opened.overview > 0 && opened.chart > 0 && opened.flows > 0 && untraced.length === 0,
    [...new Set(untraced)].join("; "),
  );
  check("mixed page: the scaling line reads 10¹⁸", scaling === "10¹⁸", `${scaling}`);
  check(
    'mixed page: More\'s block opens the receipt "Block checked", naming balanceOf and totalSupply at it',
    !!checked &&
      checked.includes(`At block ${grouped(pos.gate.block)} Rails compared`) &&
      checked.includes("balanceOf") &&
      checked.includes("totalSupply"),
    checked ? checked.replace(/\s+/g, " ").slice(0, 200) : "no receipt",
  );
  const blockN = BigInt(pos.asOf.block);
  const [stored, rho] = await Promise.all([
    client.readContract({ address: SUSDS, abi, functionName: "chi", blockNumber: blockN }),
    client.readContract({ address: SUSDS, abi, functionName: "rho", blockNumber: blockN }),
  ]).catch(() => [null, null]);
  const pageBlock = share?.match(/at block ([\d,]+)/)?.[1]?.replace(/,/g, "");
  // The page may seal a later block than the api read above; compare at the page's block.
  const [pStored, pRho] =
    pageBlock && pageBlock !== String(pos.asOf.block)
      ? await Promise.all([
          client.readContract({ address: SUSDS, abi, functionName: "chi", blockNumber: BigInt(pageBlock) }),
          client.readContract({ address: SUSDS, abi, functionName: "rho", blockNumber: BigInt(pageBlock) }),
        ])
      : [stored, rho];
  check(
    "share price receipt: names chi at the last Drip and rho as read at its block",
    !!share && share.includes(String(pStored)) && share.includes(String(pRho)) && /rpow/.test(share),
    share ? share.replace(/\s+/g, " ").slice(0, 200) : "no receipt",
  );
  await p2.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 || pass === 0 ? 1 : 0);
