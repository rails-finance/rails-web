// The notes a figure opens before its receipt (rails-ops ui-jobs 1242). The
// words of lib/liquity/receipt-notes.ts, each used and holding no value; then,
// in a browser (dom-harness.mjs, receipt-notes.dom.tsx), the inspector off
// registers nothing and marks no heading while an export still reads every
// digit, and on opens the note, then the figures. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EVENT_NOTES, TABLE_NOTES, TROVE_NOTES } from "../../lib/liquity/receipt-notes.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(path.join(REPO, f), "utf8");

const USERS = {
  TROVE_NOTES: ["economics", "trove-card", "trove", "trove-queue"].map((f) => `lib/liquity/${f}-provenance.ts`),
  EVENT_NOTES: [
    "lib/liquity/event-provenance.ts",
    "components/protocol/liquity/liquity-cells.tsx",
    "components/protocol/liquity/read-after.ts",
  ],
  TABLE_NOTES: ["components/protocol/liquity/positions-table.tsx", "components/wallet/tables/liquity-v2.ts"],
};

test("a note is plain sentences with no value in it, and some figure uses it", () => {
  for (const [name, notes] of Object.entries({ TROVE_NOTES, EVENT_NOTES, TABLE_NOTES })) {
    const users = USERS[name].map(read).join("\n");
    for (const [key, { says, working }] of Object.entries(notes)) {
      const at = `${name}.${key}`;
      assert.match(says, /^[A-Z].*\.$/, at);
      assert.doesNotMatch(`${says} ${working ?? ""}`, /[\d$Σ]|\w\(/, `${at} holds a value or a function's name`);
      if (working) assert.doesNotMatch(working, /\.$/, at);
      assert.match(users, new RegExp(`\\b${at.replace(".", "\\.")}\\b`), `${at} is used by no figure`);
    }
  }
});

test("a debt that cannot be added up opens its reason, with no note before it", async () => {
  const source = read("lib/liquity/economics-provenance.ts");
  const unread = source.slice(
    source.indexOf("Debt redeemed — no figure") - 200,
    source.indexOf("Debt redeemed — no figure"),
  );
  assert.doesNotMatch(unread.slice(unread.lastIndexOf(": {")), /words:/);
});

const POP = "[data-prov-chrome]";

// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("in a browser, the switch decides whether a figure has a note", async (t) => {
  const { bundle, launch, openPage } = await import("./dom-harness.mjs");
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("receipt-notes.dom.tsx");
    const html = `<!doctype html><html><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    const { page } = await openPage(browser, { html, js });
    const count = (sel) => page.locator(sel).count();
    const probe = (f, ...a) => page.evaluate(([f, a]) => window.probe[f](...a), [f, a]);
    const exact = { exact: "1234.567890123456789", symbol: "BOLD" };

    // Off: nothing registered, nothing to press, and the exports' digits whole.
    assert.equal(await probe("registered"), 0);
    assert.equal(await count("[data-prov-pickable], [data-heading-tip], [data-heading-notes]"), 0);
    assert.deepEqual(await probe("exact"), exact);
    await page.click("#noted > span");
    assert.equal(await count(POP), 0);

    // On: what the page already draws registers, and the headings take notes.
    await probe("arm", true);
    assert.equal(await probe("registered"), 2);
    assert.deepEqual(await page.locator("th [data-heading-tip]").allTextContents(), [
      "Collateral",
      "Debt",
      "Interest rate",
    ]);
    assert.equal(await count("[data-heading-notes]"), 1);

    // The note first, with no figure in it; its button, the receipt.
    await page.click("#noted > span");
    const note = await page.locator(POP).innerText();
    assert.ok(note.includes(TROVE_NOTES.debtUsd.says) && note.includes(TROVE_NOTES.debtUsd.working), note);
    assert.doesNotMatch(note, /\d/);
    await page.click(`${POP} [data-receipt-figures]`);
    assert.match(await page.locator(POP).innerText(), /1234\.56789[\s\S]*debt × \$1/);
    assert.equal(await count("[data-receipt-note]"), 0);
    assert.equal(await page.evaluate((p) => document.querySelector(p).contains(document.activeElement), POP), true);

    // A figure without a note opens its receipt.
    await page.click("#plain > span");
    assert.equal(await count("[data-receipt-note]"), 0);
    assert.match(await page.locator(POP).innerText(), /debt × \$1/);

    // The heading's note.
    await page.click("th [data-heading-tip]");
    assert.ok((await page.locator('th [role="tooltip"]').innerText()).includes(TABLE_NOTES.collateral.says));

    // Off again: the registry empties.
    await probe("arm", false);
    assert.equal(await probe("registered"), 0);
    assert.equal(await count("[data-prov-pickable], [data-heading-tip], [data-heading-notes]"), 0);
  } finally {
    await browser.close();
  }
});
