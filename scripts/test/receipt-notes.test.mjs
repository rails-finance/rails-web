// The words a figure's receipt opens with (rails-ops ui-jobs 1242): those of
// lib/liquity/receipt-notes.ts and lib/polaris/receipt-notes.ts, each used and holding no value; then, in a
// browser (dom-harness.mjs, receipt-notes.dom.tsx), the inspector off registers
// nothing and marks no heading while an export still reads every digit, and on
// opens the words with the figures under them. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TABLE_NOTES, TROVE_NOTES } from "../../lib/liquity/receipt-notes.ts";
import * as POLARIS from "../../lib/polaris/receipt-notes.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(path.join(REPO, f), "utf8");

const SP_LOAN_EVENTS = ["sheet.ts", "event-cards.tsx"].map((f) => `components/protocol/polaris/polaris-sp-loan-${f}`);
const SP_LOAN = ["lib/polaris/sp-loan-provenance.ts", "components/protocol/polaris/polaris-sp-loan-since-touch.tsx"];
const USERS = {
  TROVE_NOTES: ["economics", "trove-card", "trove", "trove-queue"].map((f) => `lib/liquity/${f}-provenance.ts`),
  TABLE_NOTES: ["components/protocol/liquity/positions-table.tsx", "components/wallet/tables/liquity-v2.ts"],
  POLARIS_CDP_NOTES: [
    ...["live", "since-last-event", "book", "event"].map((f) => `lib/polaris/${f}-provenance.ts`),
    ...["usd-receipt.ts", "holder-strip.ts", "economics-explanation.tsx"].map((f) => `lib/polaris/${f}`),
    "components/protocol/polaris/polaris-markets-view.tsx",
  ],
  POLARIS_LIFE_NOTES: ["lib/polaris/event-provenance.ts"],
  POLARIS_DEPOSIT_NOTES: SP_LOAN,
  POLARIS_LOAN_NOTES: SP_LOAN,
  POLARIS_PETH_NOTES: [
    "lib/polaris/peth-provenance.ts",
    "components/protocol/polaris/polaris-peth-sheet.ts",
    "components/protocol/polaris/polaris-peth-event-card.tsx",
  ],
  POLARIS_TOUCH_NOTES: [
    "lib/polaris/event-provenance.ts",
    "lib/polaris/surplus-claim.ts",
    "lib/polaris/sheet-usd.ts",
    "lib/polaris/touch-runs.tsx",
    "components/protocol/polaris/read-after.ts",
    "components/protocol/polaris/polaris-sheet.ts",
  ],
  POLARIS_STRETCH_NOTES: [
    "lib/polaris/market-note-provenance.ts",
    "lib/polaris/flows-changes.ts",
    "components/protocol/polaris/polaris-psm-gap-row.tsx",
    "components/protocol/polaris/polaris-sheet.ts",
  ],
  POLARIS_DEPOSIT_EVENT_NOTES: SP_LOAN_EVENTS,
  POLARIS_LOAN_EVENT_NOTES: [...SP_LOAN_EVENTS, "lib/polaris/sp-loan-provenance.ts"],
  POLARIS_TABLE_NOTES: ["components/protocol/polaris/positions-table.tsx"],
};
const SETS = { TROVE_NOTES, TABLE_NOTES, ...POLARIS };

test("a note is plain sentences with no value in it, and some figure uses it", () => {
  for (const [name, notes] of Object.entries(SETS)) {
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

test("a debt that cannot be added up opens on its reason", async () => {
  const source = read("lib/liquity/economics-provenance.ts");
  const unread = source.slice(
    source.indexOf("Debt redeemed — no figure") - 200,
    source.indexOf("Debt redeemed — no figure"),
  );
  assert.doesNotMatch(unread.slice(unread.lastIndexOf(": {")), /words:/);
});

const POP = "[data-prov-chrome]";

// Skipped without a launchable Chromium, a failure with REQUIRE_BROWSER=1.
test("in a browser, the switch decides whether a figure opens", async (t) => {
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

    // The words, and the figures under them, at one press.
    await page.click("#noted > span");
    const receipt = await page.locator(POP).innerText();
    const says = receipt.indexOf(TROVE_NOTES.debtUsd.says);
    assert.ok(says > 0 && receipt.indexOf("debt × $1") > says, receipt);
    assert.match(receipt, /1234\.56789/);

    // A figure without words opens its receipt.
    await page.click("#plain > span");
    assert.equal(await count("[data-receipt-words]"), 0);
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
