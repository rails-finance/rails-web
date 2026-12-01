// The wallet heading's trail (H13.4) is shared by every family: a Liquity V2
// Trove page's and an Aave V3 account page's heading, the positions menu
// (H13.2) and the protocol menu (H13.5), drawn in a browser
// (dom-harness.mjs) from one summary answer, match the snapshot taken on the
// base before ui-jobs 944 moved Polaris onto the trail. UPDATE_SNAPSHOTS=1
// writes the snapshot. Skipped without a launchable Chromium, a failure with
// REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { bundle, launch, openPage, REPO } from "./dom-harness.mjs";
import path from "node:path";

const { TRAIL_SUMMARY, TRAIL_WALLET } = await import("./wallet-trail.cases.ts");
const SNAPSHOT = path.join(REPO, "scripts/fixtures/wallet-trail/header-snapshots.json");

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;

/** The markup with React's generated ids made stable. */
const stable = (s) => s.replace(/_r_[0-9a-z]+_/g, "_r_").replace(/«r[0-9a-z]+»/g, "«r»");

/** The case's heading, then each trail menu opened in turn. */
async function capture(page, name) {
  await page.evaluate((n) => window.probe.render(n), name);
  await page.waitForSelector("[data-wallet-trail-protocol]");
  await page.waitForSelector("[data-wallet-trail-position]");
  await page.waitForTimeout(50);
  const out = { heading: stable(await page.locator("[data-position-wallet-row]").evaluate((e) => e.outerHTML)) };
  out.row = stable(await page.locator("[data-heading-row]").evaluate((e) => e.outerHTML));
  for (const [key, sel] of [
    ["positionsMenu", "[data-wallet-positions-menu] > button"],
    ["protocolMenu", "[data-wallet-protocol-menu] > button"],
  ]) {
    if ((await page.locator(sel).count()) === 0) {
      out[key] = null;
      continue;
    }
    await page.locator(sel).click();
    await page.waitForSelector("[role=menu]");
    out[key] = stable(await page.locator("[role=menu]").evaluate((e) => e.outerHTML));
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=menu]", { state: "detached" });
  }
  await page.evaluate(() => window.probe.render(null));
  return out;
}

test("the Liquity V2 and Aave V3 headings, their trail and its menus, as on the base", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: { [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY },
    });
    const got = { liquity: await capture(page, "liquity"), aave: await capture(page, "aave") };
    assert.match(got.liquity.heading, /4 positions|5 positions/);
    assert.match(got.liquity.protocolMenu, /aria-current="page"/);
    if (process.env.UPDATE_SNAPSHOTS === "1" || !existsSync(SNAPSHOT)) {
      writeFileSync(SNAPSHOT, `${JSON.stringify(got, null, 2)}\n`);
      if (process.env.UPDATE_SNAPSHOTS !== "1") assert.fail(`no snapshot: wrote ${SNAPSHOT}; run again`);
      return;
    }
    const want = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
    for (const c of Object.keys(want))
      for (const k of Object.keys(want[c])) assert.equal(got[c][k], want[c][k], `${c}.${k}`);
  } finally {
    await browser.close();
  }
});

/** A case's trail as text: each crumb, then each menu's rows. */
async function trailText(page, name) {
  await page.evaluate((n) => window.probe.render(n), name);
  await page.waitForSelector("[data-wallet-trail-position]");
  await page.waitForTimeout(50);
  const crumbs = await page
    .locator("[data-wallet-trail] ol > li")
    .evaluateAll((ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim()));
  const out = { crumbs, back: await page.locator("[data-back-row] button").count() };
  for (const [key, sel] of [
    ["positionsMenu", "[data-wallet-positions-menu] > button"],
    ["protocolMenu", "[data-wallet-protocol-menu] > button"],
  ]) {
    if ((await page.locator(sel).count()) === 0) continue;
    await page.locator(sel).click();
    await page.waitForSelector("[role=menu]");
    out[key] = await page
      .locator("[role=menu]")
      .evaluate((m) =>
        [...m.children].map((c) =>
          c.getAttribute("role") === "separator"
            ? "---"
            : `${c.textContent.replace(/\s+/g, " ").trim()}${c.getAttribute("aria-current") === "page" ? " ✓" : ""}${c.tagName === "A" ? ` -> ${c.getAttribute("href")}` : ""}`,
        ),
      );
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=menu]", { state: "detached" });
  }
  await page.evaluate(() => window.probe.render(null));
  return out;
}

test("Polaris pages on the shared trail: N positions ⟩ Polaris ⟩ position, the map first in the protocol menu", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  const { BARE_SUMMARY, BARE_WALLET } = await import("./wallet-trail.cases.ts");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: {
        [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY,
        [`/api/chain/wallet/${BARE_WALLET}/summary`]: BARE_SUMMARY,
      },
    });
    const W = TRAIL_WALLET;
    const protocolRows = (tick) => [
      `Polaris map${tick === "map" ? " ✓" : ` -> /sepolia/polaris/map/${W}`}`,
      "---",
      `pETH account${tick === "peth" ? " ✓" : ` -> /sepolia/polaris/peth/${W}`}`,
      `Open: GOLDp · CDP #93277${tick === "cdp" ? " ✓" : " -> /sepolia/polaris/goldp/93277"}`,
      "Closed: USDp · CDP #12 -> /sepolia/polaris/usdp/12",
      "Open: USDp · Earn Pool deposit #7 -> /sepolia/polaris/stability-pool/usdp/7",
      "Open: Floor Loan #28 -> /sepolia/polaris/reserve-loans/28",
    ];
    const cdp = await trailText(page, "polaris-cdp");
    // The protocol crumb's chain glyph and mark are named images; the card
    // names the position, after its status dot's word.
    assert.deepEqual(cdp.crumbs, ["5 positions", "Polaris", "OpenGOLDp · Position #93277"]);
    assert.equal(cdp.back, 0, "the trail replaces Back");
    assert.deepEqual(cdp.protocolMenu, protocolRows("cdp"));
    assert.deepEqual(cdp.positionsMenu, [
      `Polaris -> /wallet/${W}?protocol=polaris`,
      "Polaris on the Sepolia testnet only",
    ]);

    const peth = await trailText(page, "polaris-peth");
    assert.deepEqual(peth.crumbs, ["5 positions", "Polaris", "pETH account"]);
    assert.deepEqual(peth.protocolMenu, protocolRows("peth"));

    const map = await trailText(page, "polaris-map");
    assert.deepEqual(map.crumbs, ["5 positions", "Polaris", "Polaris map"]);
    assert.equal(map.back, 0);
    assert.deepEqual(map.protocolMenu, protocolRows("map"), "?market= keeps the map ticked");

    // No Polaris rows: the map and the pETH account.
    const bare = await trailText(page, "polaris-bare");
    assert.deepEqual(bare.crumbs, ["1 position", "Polaris", "Polaris map"]);
    assert.deepEqual(bare.protocolMenu, [
      "Polaris map ✓",
      "---",
      `pETH account -> /sepolia/polaris/peth/${BARE_WALLET}`,
    ]);
  } finally {
    await browser.close();
  }
});
