// What the notes no saved page holds print once opened: a vault's terms (Aave's
// and Morpho's), a Polaris position's PSM share, and the liquidations between two
// touches of a stability-pool deposit. The rate notes' words are
// market-note-words.test.mjs's. Run: npm test
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const [browser, js] = await Promise.all([launch(), bundle("market-note-bodies.dom.tsx")]);
const skip = browser ? false : "no Chromium to launch";
let page;
before(async () => {
  if (!browser) return;
  ({ page } = await openPage(browser, { html: shell(""), js }));
  await page.waitForSelector("#liquidationsShort [data-market-note]");
});
after(() => browser?.close());

/** A row's body once opened. */
async function body(id, at) {
  await page.locator(`#${id} [aria-expanded=false]`).first().click();
  const says = page.locator(`#${id}`).getByRole("button", { name: "what this note says" });
  if (await says.count()) await says.click();
  return (await page.locator(`#${id} ${at}`).first().innerText()).replace(/\s+/g, " ").trim();
}

const READ = "Read at block 23,000,000";
const TERMS = {
  sghoRate: "The rate the vault pays changed for every holder at once.",
  cooldown: "The wait before a holder can redeem changed for everyone at once, from 20 days.",
  unstakeWindow: "The time a holder has to redeem after the cooldown changed for everyone at once, from 36 hours.",
  morphoFee: "The vault's share of the interest its markets earn changed for every holder at once.",
  morphoName: "The vault's share token was given its name.",
  morphoSymbol: "The vault's share token was given its symbol.",
};
for (const [id, says] of Object.entries(TERMS))
  test(`${id}: the explanation, then the block`, { skip }, async () =>
    assert.equal(await body(id, "[data-note-explanation]"), `${says} ${READ}`),
  );

test("a wait's figure reads in days", { skip }, async () => {
  for (const [id, words] of [
    ["cooldown", "7 days"],
    ["unstakeWindow", "1 day"],
  ])
    assert.match(
      (await page.locator(`#${id} [data-market-note]`).innerText()).replace(/\s+/g, " "),
      new RegExp(`\\b${words}\\b`),
    );
});

test("a deposit's event that no liquidation accounts for", { skip }, async () => {
  assert.equal(
    await body("liquidationsNone", "[data-sp-liquidations-residual]"),
    "This deposit's event on 1 Jul '25 recorded 5,800 BOLD burned and 3 rETH paid in, and no liquidation since the event before it accounts for this.",
  );
});

const PEG = (stable, peg) =>
  `Peg defence keeps ${stable} near ${peg}. Anyone can swap pETH for new ${stable}, or ${stable} back for pETH, and each swap changes every open position's collateral and debt by its share. This position's share is recorded at its next event.`;
test("psm: what peg defence is, under the share's figures", { skip }, async () => {
  assert.equal(await body("psm", "[data-psm-gap] > :last-child"), PEG("USDp", "$1"));
  assert.deepEqual(await page.locator("#psm [data-psm-gap-line] > .tabular-nums").allInnerTexts(), [
    "+0.5 pETH",
    "+900 USDp",
    "+100 USDp",
    "12",
  ]);
});

test("psm: the gold market names its token and its target", { skip }, async () => {
  assert.equal(
    await body("psmGold", "[data-psm-gap] > :last-child"),
    PEG("GOLDp", "the price of a troy ounce of gold"),
  );
});

test("psm: the swaps are between the two events, and across the events of a run", { skip }, async () => {
  for (const [id, label] of [
    ["psm", "Swaps between the two events"],
    ["psmRun", "Swaps across these events"],
  ]) {
    if ((await page.locator(`#${id} [data-psm-gap]`).count()) === 0) await body(id, "[data-psm-gap]");
    assert.match(await page.locator(`#${id} [data-psm-gap-line=trades]`).innerText(), new RegExp(`^${label}`));
  }
});

const VALUED = "Each gain is valued in BOLD at the price when its liquidation happened.";
test("liquidations that add up to the touch say only what they are valued at", { skip }, async () => {
  assert.equal(await body("liquidations", "[data-sp-liquidations] > :last-child"), VALUED);
});

test("liquidations that do not add up say by how much", { skip }, async () => {
  assert.equal(
    await body("liquidationsShort", "[data-sp-liquidations] > :last-child"),
    `${VALUED} This deposit's event on 1 Jul '25 recorded 5,800 BOLD burned and 3 rETH paid in; these liquidations account for all but 100 BOLD.`,
  );
});
