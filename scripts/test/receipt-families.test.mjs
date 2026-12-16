// One receipt per figure, checked mechanically across the families (rails-ops ui-jobs 1042). Each family's event
// card is drawn through its components (receipt-families.dom.tsx) on its event page and as an opened timeline
// row, and every entry its registry holds is read (receipt-families.collect.mjs). Within one receipt label:
//   - the entries stating one value (as an event card compares values: sign, thousands commas and trailing
//     fractional zeros dropped, and a leading "$") hold one key, so no symbol or sign splits a figure;
//   - no two values are one figure printed twice, the shorter a rounding of the longer: a float's 15 digits
//     against the decimal string's 22, a face's two decimals against the exact figure, or a float subtraction's
//     noise (0.30000000000000004 against 0.3).
// A label that names different figures by design is exempt only through ALLOW, with its reason.
// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { eventScopedValue, receiptKeysAmong } from "../../lib/shared/receipt-key.ts";
import { formatExact } from "../../lib/utils/format.ts";
import { collectFamilyCard } from "./receipt-families.collect.mjs";

/** `<family>:<label>` → why the label's values are one prov stating different figures. Empty: a label whose
 *  entries state different values (PWN's deadline before, after and change; a transition's before and after; a
 *  party chip's address beside an amount) is no split by the rules above, so it needs no entry. */
const ALLOW = {};

const PLAIN = /^\d+(\.\d+)?$/;

/** Whether `a` and `b` (plain decimals, a with fewer decimals) are one figure, `a` the rounding of `b`: a face
 *  rounded to its decimals, or a float's noise past the 12th significant digit. */
function roundingOf(a, b) {
  const da = a.split(".")[1]?.length ?? 0;
  const db = b.split(".")[1]?.length ?? 0;
  if (da >= db || Number(a) === 0) return false;
  if (Math.abs(Number(a) - Number(b)) <= Math.abs(Number(b)) * 1e-12) return true;
  return da > 0 && Number(b).toFixed(da) === a;
}

/** The splits one card's entries show, as messages. */
export function splitsOf(family, entries, eventScoped) {
  const keys = receiptKeysAmong(
    entries.map((e) => ({ label: e.label, value: e.value, symbol: e.symbol })),
    eventScoped,
  );
  const byLabel = new Map();
  entries.forEach((e, i) => {
    const list = byLabel.get(e.label) ?? [];
    // A currency marker is a symbol: "$0" and "0" are one figure.
    list.push({ ...e, key: keys[i], norm: eventScopedValue(e.value).replace(/^\$/, "") });
    byLabel.set(e.label, list);
  });
  const out = [];
  for (const [label, list] of byLabel) {
    if (ALLOW[`${family}:${label}`]) continue;
    const byValue = new Map();
    for (const e of list) byValue.set(e.norm, [...(byValue.get(e.norm) ?? []), e]);
    for (const [norm, same] of byValue) {
      const ks = new Set(same.map((e) => e.key));
      if (ks.size > 1) out.push(`${label} = ${norm}: ${[...ks].join("  /  ")}`);
    }
    const values = [...byValue.keys()].filter((v) => PLAIN.test(v));
    for (const a of values)
      for (const b of values)
        if (a !== b && roundingOf(a, b))
          out.push(`${label}: ${a} is ${b} rounded (${byValue.get(a)[0].value} / ${byValue.get(b)[0].value})`);
  }
  return out;
}

test("the splitter flags a float tail, a rounded face and a symbol, and passes one figure stated twice", () => {
  const e = (value, symbol = "WETH") => ({ label: "Moved", value, symbol });
  assert.deepEqual(splitsOf("t", [e("+1,234.50"), e("1234.5"), e("−1,234.5")], true), []);
  assert.equal(splitsOf("t", [e("1,234.56789012346"), e("1234.567890123456789012")], true).length, 1);
  assert.equal(splitsOf("t", [e("1,234.57"), e("1234.567891")], true).length, 1);
  assert.equal(splitsOf("t", [e("0.30000000000000004"), e("0.3")], true).length, 1);
  assert.equal(splitsOf("t", [e("5", "WETH"), e("5", "USDC")], true).length, 1);
  // Two figures under one label (a before and an after) are no split.
  assert.deepEqual(splitsOf("t", [e("0.8"), e("1.1")], true), []);
});

test("f(x)'s cell path draws a move over 1,000 as a transition, keyed as the sheet keys it", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const r = await collectFamilyCard(page, "fx-cells|timeline");
    assert.equal(r.error, undefined);
    const text = await page.locator('[data-family-card="fx-cells|timeline"]').innerText();
    assert.doesNotMatch(text, /NaN/);
    const of = (re) => r.entries.filter((e) => !e.echo && re.test(e.label) && e.symbol === "stETH");
    // Before, after and change all registered: the transition drew.
    assert.deepEqual(
      of(/just BEFORE/).map((e) => e.value),
      ["0.8"],
    );
    assert.deepEqual(
      of(/AFTER this event/).map((e) => e.value),
      ["1001.1"],
    );
    const change = of(/moved$/);
    assert.equal(change.length, 1);
    // The sheet's form for the same move (fx-sheet.tsx: formatExact of the float difference).
    assert.equal(eventScopedValue(change[0].value), eventScopedValue(formatExact(1001.1 - 0.8)));
    const keys = receiptKeysAmong(r.entries, r.eventScoped);
    assert.equal(new Set(keys.filter((_, i) => r.entries[i].label === change[0].label)).size, 1);
  } finally {
    await browser.close();
  }
});

test("a ledger cell with a before over 1,000 restates both dollar figures at today's price", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    const sec = page.locator('[data-family-card="ledger-today|timeline"]');
    const usd = () => sec.locator("[data-ledger-closed-usd]").allInnerTexts();
    // The event's price first: 10,000 → 12,000 WETH at $2,400.
    assert.deepEqual(
      (await usd()).map((s) => s.replace(/\s+/g, " ").trim()),
      Array(2).fill("$24,000,000$28,800,000"),
    );
    await sec.locator("[data-price-basis-press]").first().click();
    await page.waitForTimeout(100);
    // At the latest block's $2,500, both cells (chainTruthCells and useChainTruthCells) state a before.
    const today = (await usd()).map((s) => s.replace(/\s+/g, " ").trim());
    assert.deepEqual(today, Array(2).fill("$25,000,000$30,000,000"));
    assert.doesNotMatch(await sec.innerText(), /NaN/);
  } finally {
    await browser.close();
  }
});

test("every family's card registers one key per figure, on its event page and as a timeline row", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-families.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    const cards = await page.evaluate(() => window.probe.cards);
    for (const [what, why] of Object.entries(await page.evaluate(() => window.probe.notRendered)))
      t.diagnostic(`not drawn: ${what} (${why})`);
    const failures = [];
    for (const card of cards) {
      const family = card.split("|")[0];
      const r = await collectFamilyCard(page, card);
      if (r.error) {
        failures.push(`${card}: ${r.error}`);
        continue;
      }
      t.diagnostic(`${card}: ${r.entries.length} entries under ${new Set(r.entries.map((e) => e.label)).size} labels`);
      for (const s of splitsOf(family, r.entries, r.eventScoped)) failures.push(`${card}: ${s}`);
    }
    assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
  } finally {
    await browser.close();
  }
});
