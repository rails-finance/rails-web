// One receipt per figure (rails-ops ui-jobs 1042). The key a receipt is known by (lib/shared/receipt-key.ts):
// inside an event card the value is compared without its sign, thousands commas or trailing fractional zeros,
// and a figure naming no token takes its twin's symbol; a card spanning several events and a page-level scope
// keep the strict key.
// The head's exact figure from the decimal string carries all the digits a transition's change does
// (receipt-keys.render.mjs, through tsx). In a browser (dom-harness.mjs, receipt-keys.dom.tsx), a head figure
// and the opened card's repeat of it register one key, through each path a repeat registers by, and a run's
// card keeps two events' figures apart. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  eventScopedValue,
  receiptKey,
  receiptKeyAmong,
  receiptKeysAmong,
  sameTargets,
} from "../../lib/shared/receipt-key.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("inside an event's registry a value agrees signed, unsigned and grouped; a page's keeps them apart", () => {
  const event = (v) => receiptKey("Amount repaid", v, "USDC", true);
  const page = (v) => receiptKey("Amount repaid", v, "USDC", false);
  for (const v of ["+5", "−5", "-5", "5", "− 5"]) assert.equal(event(v), event("5"), v);
  assert.equal(event("1,000.5"), event("1000.5"));
  assert.equal(event("−1,000.5"), event("+1000.5"));
  assert.equal(new Set(["+5", "−5", "-5", "5"].map(page)).size, 4);
  assert.notEqual(page("1,000.5"), page("1000.5"));
  assert.equal(eventScopedValue(" +1,234,567.5 "), "1234567.5");
});

test("different magnitudes never agree, nor does a rounded figure", () => {
  const event = (v) => receiptKey("Amount", v, "WETH", true);
  assert.notEqual(event("5"), event("50"));
  assert.notEqual(event("1,000.5"), event("1,000.05"));
  assert.notEqual(event("100"), event("1"));
  assert.notEqual(event("1.23456789012345"), event("1.234567890123456789"));
});

test("inside an event's registry trailing fractional zeros drop; a page's keeps them", () => {
  const event = (v) => receiptKey("Debt", v, "ZCHF", true);
  const page = (v) => receiptKey("Debt", v, "ZCHF", false);
  assert.equal(event("1000.50"), event("1000.5"));
  assert.equal(event("+1,000.50"), event("1,000.5"));
  assert.equal(event("0.10"), event("0.1"));
  assert.equal(event("2.0"), event("2"));
  assert.equal(eventScopedValue("100"), "100");
  assert.equal(eventScopedValue("1,000.00"), "1000");
  assert.notEqual(page("1000.50"), page("1000.5"));
});

test("every figure's key, the keyed list built once, matches the figure's", () => {
  const all = [
    { label: "Collateral after", value: "12.5", symbol: "WETH" },
    { label: "Collateral after", value: "12.50", symbol: null },
    { label: "Shares", value: "7", symbol: "" },
  ];
  for (const scoped of [true, false])
    assert.deepEqual(
      receiptKeysAmong(all, scoped),
      all.map((f) => receiptKeyAmong(f, all, scoped)),
    );
});

test("a pinned receipt moves its pill only when its key or its instances change", () => {
  const at = { key: "Debt|1000.5|ZCHF", ids: ["a", "b"] };
  assert.equal(sameTargets(null, at), false, "the first locate draws (and may scroll)");
  assert.equal(sameTargets(at, { key: at.key, ids: ["a", "b"] }), true, "a live read's emit leaves it alone");
  assert.equal(sameTargets(at, { key: at.key, ids: ["a", "b", "c"] }), false, "a twin registered");
  assert.equal(sameTargets(at, { key: "Debt|1000.5|", ids: ["a", "b"] }), false, "the key changed");
  const node = {};
  const drawn = { key: at.key, ids: ["a|sig1"], nodes: [node] };
  assert.equal(sameTargets(drawn, { key: at.key, ids: ["a|sig2"], nodes: [node] }), false, "re-registered content");
  assert.equal(sameTargets(drawn, { key: at.key, ids: ["a|sig1"], nodes: [{}] }), false, "a new node draws it");
  assert.equal(sameTargets(drawn, { key: at.key, ids: ["a|sig1"], nodes: [node] }), true);
});

test("a null symbol and an empty one agree, in either scope", () => {
  for (const scoped of [true, false])
    assert.equal(receiptKey("Shares", "7", null, scoped), receiptKey("Shares", "7", "", scoped));
});

test("in an event's registry a figure naming no token takes the symbol of its label and value's twin", () => {
  const cell = { label: "Collateral after", value: "12.5", symbol: "WETH" };
  const echo = { label: "Collateral after", value: "12.5", symbol: null };
  const other = { label: "Collateral after", value: "12.6", symbol: null };
  const all = [cell, echo, other];
  assert.equal(receiptKeyAmong(echo, all, true), receiptKeyAmong(cell, all, true));
  assert.notEqual(receiptKeyAmong(other, all, true), receiptKeyAmong(cell, all, true));
  assert.notEqual(receiptKeyAmong(echo, all, false), receiptKeyAmong(cell, all, false));
  // A label with no twin keeps no symbol.
  assert.equal(receiptKeyAmong({ ...echo, label: "Debt after" }, all, true), "Debt after|12.5|");
});

test("a figure in no token (an empty symbol) takes no twin's symbol", () => {
  const cell = { label: "Shares", value: "7", symbol: "WETH" };
  const bare = { label: "Shares", value: "7", symbol: "" };
  assert.equal(receiptKeyAmong(bare, [cell, bare], true), "Shares|7|");
  assert.notEqual(receiptKeyAmong(bare, [cell, bare], true), receiptKeyAmong(cell, [cell, bare], true));
});

test("an 18-decimal change: the head's exact from its decimal string and the transition cell's change are one string", () => {
  const r = JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/receipt-keys.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  );
  for (const side of ["in", "out"]) {
    assert.equal(r[side].signed, r[side].changeExact, side);
    assert.equal(r[side].labeled, r[side].changeExact.slice(1), side);
    assert.match(r[side].changeExact, /1,234\.567890123456789012$/);
    // From the float, 15 significant digits: the receipt the head registered before.
    assert.notEqual(r[side].float, r[side].changeExact);
  }
});

// The cards receipt-keys.dom.tsx draws, each with its head figure's receipt label.
const CARDS = {
  "stat-cells": ["Amount repaid"],
  "stat-cell": ["Amount borrowed"],
  sheet: ["Collateral deposited"],
  cow: ["Sold", "Bought"],
  aave: ["The WETH this operation moved on the supplied side"],
  maker: ["Collateral (WETH) moved by this operation"],
  frankencoin: ["The ZCHF debt change this event made"],
};

// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("a head figure and the opened card's repeat of it register one receipt key, on every path", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-keys.dom.tsx");
    const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    await page.evaluate(() => window.probe.arm());
    for (const [card, labels] of Object.entries(CARDS)) {
      const sec = page.locator(`[data-receipt-card="${card}"]`);
      const closed = sec.locator('div[role=button][aria-expanded="false"]');
      if (await closed.count()) await closed.first().click();
      const tab = sec.getByRole("tab", { name: "Figures" });
      if (await tab.count()) await tab.click();
      // Each before → after shows its change, so the change registers.
      for (const b of await sec.locator('button[aria-label="Show total change"]').all()) await b.click();
      await sec.locator("[data-prov-pickable]").first().click();
      const entries = await page.evaluate(() => window.probe.receipts());
      assert.ok(entries, `${card}: the pick pinned no receipt`);
      for (const label of labels) {
        const of = entries.filter((e) => e.label === label);
        assert.ok(
          of.length >= 2,
          `${card}: the head and the repeat both register ${label}: ${JSON.stringify(entries)}`,
        );
        assert.equal(new Set(of.map((e) => e.key)).size, 1, `${card}: ${label} → ${JSON.stringify(of)}`);
      }
    }
    // A run's card holds a +100 and a −100 USDC from two events under one label: two receipts.
    await page.locator('[data-receipt-card="run"] [data-prov-pickable]').first().click();
    const run = (await page.evaluate(() => window.probe.receipts())).filter((e) => e.label === "USDC moved");
    assert.equal(run.length, 2, JSON.stringify(run));
    assert.equal(new Set(run.map((e) => e.key)).size, 2, `run: ${JSON.stringify(run)}`);
  } finally {
    await browser.close();
  }
});
