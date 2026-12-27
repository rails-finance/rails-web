// The Polaris CDP page's saved samples, for the verifiers that read the page.
// ----------------------------------------------------------------------------
// The page opens a saved CDP with `?fixture=<name>`
// (lib/polaris/position-page-fixture.ts). A sample's file holds what the chain
// and the index answered: `chain`, the live read, and `rows`, the CDPUpdated
// logs in raw units. `figuresOf` works out from those raw integers what the
// page should state, and imports none of the page's code.
//
//   const s = polarisSample("sample");
//   const ctx = await sampleContext(browser);
//   const page = await openSample(ctx, s);
//   const equity = await readFigure(page, figure("Equity"));
//
// `sampleContext` sends nothing but the page's own requests: any other origin,
// and any /api/ request without `?fixture=`, is aborted.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OVERVIEW_ONLY } from "./event-pane.mjs";
import { BASE } from "./host.mjs";
import { formatCompact } from "./house-format.mjs";
import { armInspector } from "./prov-inspector.mjs";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../fixtures/polaris-position-page");

/** `PARTS=fixtures` reads the samples alone, `PARTS=live` the live checks
 *  alone; unset, both. */
const PARTS = process.env.PARTS ? process.env.PARTS.split(",").map((x) => x.trim()) : null;
export const inPart = (part) => !PARTS || PARTS.includes(part);

const WAD = 10n ** 18n;
/** A raw 1e18 amount as a number. */
export const wad = (raw) => Number(raw) / 1e18;
/** A raw 1e18 amount in full: "0.488173980984024772". */
export const wadText = (raw) => {
  const n = BigInt(raw);
  const abs = n < 0n ? -n : n;
  const places = (abs % WAD).toString().padStart(18, "0").replace(/0+$/, "");
  return `${n < 0n ? "−" : ""}${(abs / WAD).toLocaleString("en-US")}${places ? `.${places}` : ""}`;
};

export function polarisSample(name) {
  const file = JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const rows = [...file.rows].sort(
    (a, b) => Number(a.block_number) - Number(b.block_number) || a.log_index - b.log_index,
  );
  return {
    name,
    ...file,
    rows,
    stable: file.market === "goldp" ? "GOLDp" : "USDp",
    path: `/sepolia/polaris/${file.market}/${file.id}?fixture=${name}`,
  };
}

/** What the sample's reads come to, from the raw integers. */
export function figuresOf({ chain, rows }) {
  const sum = (key, take = (n) => n, of = rows) => wad(of.reduce((a, r) => a + take(BigInt(r[key] ?? 0)), 0n));
  const up = (n) => (n > 0n ? n : 0n);
  const down = (n) => (n < 0n ? -n : 0n);
  // A liquidation's legs are the protocol's, so the holder's sums leave them out.
  const own = rows.filter((r) => r.action !== "liquidate");
  const liquidation = rows.find((r) => r.action === "liquidate") ?? null;
  const last = rows[rows.length - 1];
  const life = {
    deposited: sum("coll_change", up, own),
    withdrawn: sum("coll_change", down, own),
    borrowed: sum("debt_change", up, own),
    repaid: sum("debt_change", down, own),
    interest: sum("accrued_interest"),
    stabilityGains: sum("stable_gain"),
    reward: sum("bc_token_gain"),
    collIn: sum("mint_redeem_coll_gain", up),
    collOut: sum("mint_redeem_coll_gain", down),
    debtIn: sum("mint_redeem_debt_gain", up),
    debtOut: sum("mint_redeem_debt_gain", down),
    minted: sum("stables_minted_to_ensure_zero_debt"),
    // Each share at the price of the block it was written in.
    psmAtSettle: rows.reduce(
      (a, r) => a + wad(r.mint_redeem_coll_gain) * wad(r.price_at_block_raw) - wad(r.mint_redeem_debt_gain),
      0,
    ),
  };
  const f = { life, last, liquidation };
  if (!chain) return f;

  const price = wad(chain.price.pethInDebtRaw);
  const psmColl = wad(chain.mintRedeemCollChangeRaw);
  const psmDebt = wad(chain.mintRedeemDebtChangeRaw);
  f.price = price;
  f.psmNow = (life.collIn - life.collOut) * price - (life.debtIn - life.debtOut);

  const open = chain.isOpen;
  const coll = open ? wad(chain.entireCollRaw) : 0;
  const debt = open ? wad(chain.entireDebtRaw) : 0;
  const surplus = liquidation ? wad(liquidation.coll_surplus) : 0;
  const escrow = liquidation ? wad(liquidation.flat_comp) : 0;
  f.holding =
    coll +
    life.withdrawn +
    surplus -
    escrow -
    life.deposited +
    (life.borrowed + life.minted - life.repaid - debt) / price;
  f.holdingShare = f.holding / life.deposited;
  if (!open) return f;

  // The legs that build up between events, in the stablecoin at today's price.
  f.legs = {
    psm: psmColl * price - psmDebt,
    reward: wad(chain.bcTokenGainRaw) * price,
    interest: -wad(chain.accruedInterestRaw),
    stabilityGain: wad(chain.accruedStablesRaw),
  };
  f.pending = f.legs.psm + f.legs.reward + f.legs.interest + f.legs.stabilityGain;
  f.equity = coll * price - debt;
  // The last event's own amounts, at its own block's price.
  const priceThen = wad(last.price_at_block_raw);
  f.priceThen = priceThen;
  f.equityThen = wad(last.new_coll) * priceThen - wad(last.new_debt);
  f.fromPrice = wad(last.new_coll) * (price - priceThen);
  f.yearly = wad(chain.recordedDebtRaw) * chain.interestRate;
  f.yearlyOnEntire = debt * chain.interestRate;
  return f;
}

/** "+1.71 USDp" / "−0.02 USDp", as the overview signs a figure. */
export const signedAmount = (n, unit) => `${n < 0 ? "−" : "+"}${formatCompact(Math.abs(n))}${unit ? ` ${unit}` : ""}`;
/** A signed decimal with a real or an ASCII minus, as a number. */
export const parseSigned = (s) => (s ? Number(s.replace(/[,+]/g, "").replace(/−/g, "-")) : NaN);

const HERE = new URL(BASE).origin;
/** A context that opens samples and sends nothing else. */
export async function sampleContext(browser, options = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1400 },
    permissions: ["clipboard-read", "clipboard-write"],
    ...options,
  });
  await ctx.route(
    (u) => u.origin !== HERE || u.pathname.startsWith("/api/"),
    (route) => {
      const u = new URL(route.request().url());
      return u.origin === HERE && u.searchParams.get("fixture") ? route.continue() : route.abort();
    },
  );
  return ctx;
}

/** A sample's page, its overview drawn. `at` lands it on an event. Throws
 *  where the page does not answer 200. */
export async function openSample(ctx, sample, { at } = {}) {
  const page = await ctx.newPage();
  const url = `${BASE}${sample.path}${at ? `&at=${encodeURIComponent(at)}` : ""}`;
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180_000 });
  if (res?.status() !== 200) throw new Error(`${url} answered ${res?.status()}`);
  await page.locator(OVERVIEW).waitFor({ state: "visible", timeout: 60_000 });
  return page;
}

export const OVERVIEW = "[data-polaris-first-view]";
export const figure = (label) => `[data-first-view-figure="${label}"]${OVERVIEW_ONLY}`;
export const headline = (hook) => `[data-first-view-headline="${hook}"]${OVERVIEW_ONLY}`;
const TIP_FIGURES = "[data-first-view-tip-figures]";

/** What an element shows: no words for a screen reader alone, no open tip. */
export const shownText = (locator) =>
  locator.evaluate((el) => {
    const copy = el.cloneNode(true);
    for (const x of copy.querySelectorAll('.sr-only, [role="tooltip"]')) x.remove();
    return copy.textContent.replace(/\s+/g, " ").trim();
  });

/** Press a figure's label until its tip is open; its bubble. */
async function openTip(page, selector) {
  const trigger = page.locator(`${selector} [data-reveal-tip]`).first();
  const bubble = trigger.locator('> [role="tooltip"]');
  for (let i = 0; i < 5 && (await bubble.count()) === 0; i++) {
    await trigger.locator('> [aria-hidden="true"]').first().click();
    await page.waitForTimeout(200);
  }
  return bubble;
}
async function closeTip(page, selector) {
  const trigger = page.locator(`${selector} [data-reveal-tip]`).first();
  if ((await trigger.locator('> [role="tooltip"]').count()) > 0)
    await trigger.locator('> [aria-hidden="true"]').first().click();
}

/** One figure or headline of the overview: its value as shown, its amount in
 *  full where it carries one, and its tip, opened: the words, and the figures
 *  under them by label. Null where the overview draws no such figure. */
export async function readFigure(page, selector) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return null;
  const label = await shownText(el.locator("[data-reveal-tip]").first());
  const value = (await shownText(el)).slice(label.length).trim();
  const exact = await el
    .locator("[data-prov-exact]")
    .evaluateAll((els) => els[0] && { value: els[0].dataset.provExact, symbol: els[0].dataset.provSymbol });
  const bubble = await openTip(page, selector);
  const tip = await bubble.evaluate((b, sel) => {
    const list = b.querySelector(sel);
    const cells = [...(list?.children ?? [])].map((c) => c.textContent.replace(/\s+/g, " ").trim());
    const copy = b.cloneNode(true);
    copy.querySelector(sel)?.remove();
    return {
      words: copy.textContent.replace(/\s+/g, " ").trim(),
      figures: cells.flatMap((c, i) => (i % 2 ? [] : [[c, cells[i + 1]]])),
    };
  }, TIP_FIGURES);
  await closeTip(page, selector);
  return {
    label,
    value,
    exact: exact ?? null,
    words: tip.words,
    order: tip.figures.map(([l]) => l),
    tip: Object.fromEntries(tip.figures),
  };
}

/** The receipt of the figure a tip lists under `label`, or, with no label, of
 *  the figure's own value. Null where it opens none. */
export async function receiptOf(page, selector, label) {
  if (!(await armInspector(page))) return null;
  const el = page.locator(selector).first();
  let value;
  if (label == null) value = el.locator("span.prov-locate-box").first();
  else {
    const bubble = await openTip(page, selector);
    const at = await bubble
      .locator(`${TIP_FIGURES} > *`)
      .evaluateAll((els, l) => els.findIndex((e) => e.textContent.trim() === l), label);
    if (at < 0) return null;
    value = bubble
      .locator(`${TIP_FIGURES} > *`)
      .nth(at + 1)
      .locator("span.prov-locate-box")
      .first();
  }
  const pop = page.locator(".prov-inspect-pop");
  await value.click({ timeout: 5000 }).catch(() => {});
  const text = await pop.innerText({ timeout: 5000 }).catch(() => null);
  if (text != null) await page.keyboard.press("Escape");
  await pop.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  if (label != null) await closeTip(page, selector);
  return text?.replace(/\s+/g, " ") ?? null;
}

/** The notice's lines, by id, and whether each is a caution. */
export const readNotice = (page) =>
  page.locator("[data-notice-line]").evaluateAll((els) =>
    els.map((e) => ({
      id: e.dataset.noticeLine,
      text: e.textContent.replace(/\s+/g, " ").trim(),
      caution: e.closest("[data-notice-caution]") != null,
    })),
  );
export const summaryText = (page) => shownText(page.locator("[data-first-view-summary]").first());
/** What the page shows, as one line. */
export const pageText = async (page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");
