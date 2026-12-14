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
  const out = {
    crumbs,
    back: await page.locator("[data-back-row] button").count(),
    elsewhere: await page
      .locator("[data-wallet-positions-menu]")
      .getAttribute("data-wallet-elsewhere")
      .catch(() => null),
  };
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
    if (key === "positionsMenu")
      out.rowLabels = await page
        .locator("[role=menu] [data-wallet-protocol-row]")
        .evaluateAll((rs) => rs.map((r) => r.getAttribute("aria-label")));
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=menu]", { state: "detached" });
  }
  await page.evaluate(() => window.probe.render(null));
  return out;
}

test("Polaris pages on the shared trail: N positions ⟩ Polaris ⟩ position, the map first in the protocol menu", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  const { BARE_SUMMARY, BARE_WALLET, EMPTY_SUMMARY, EMPTY_WALLET, FAILED_WALLET } = await import(
    "./wallet-trail.cases.ts"
  );
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: {
        [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY,
        [`/api/chain/wallet/${BARE_WALLET}/summary`]: BARE_SUMMARY,
        [`/api/chain/wallet/${EMPTY_WALLET}/summary`]: EMPTY_SUMMARY,
        // The route's answer to a failed read: its error, no positions.
        [`/api/chain/wallet/${FAILED_WALLET}/summary`]: { address: FAILED_WALLET, error: "no answer", positions: [] },
      },
    });
    const W = TRAIL_WALLET;
    const protocolRows = (tick) => [
      `Polaris map${tick === "map" ? " ✓" : ` -> /sepolia/polaris/map/${W}`}`,
      "---",
      `pETH account${tick === "peth" ? " ✓" : ` -> /sepolia/polaris/peth/${W}`}`,
      `Open: GOLDp · Position #93277${tick === "cdp" ? " ✓" : " -> /sepolia/polaris/goldp/93277"}`,
      "Closed: USDp · Position #12 -> /sepolia/polaris/usdp/12",
      "Open: USDp · Deposit #7 -> /sepolia/polaris/stability-pool/usdp/7",
      "Open: Floor Loan #28 -> /sepolia/polaris/reserve-loans/28",
      // Six positions: five shown, the page's among them, then the rest.
      "1 more -> /wallet/" + W + "?protocol=polaris",
    ];
    const cdp = await trailText(page, "polaris-cdp");
    // The first crumb is the wallet's, as on the Liquity page of the same
    // wallet: its five mainnet positions counted, Polaris listed among the
    // protocols, not counted. The card names the position after its status
    // dot's word; the protocol crumb's chain glyph and mark are named images.
    const liquity = await trailText(page, "liquity");
    assert.equal(liquity.crumbs[0], "5 positions");
    // The page is among the count on the Liquity page; the Polaris page's
    // position is listed, not counted.
    assert.equal(liquity.elsewhere, "others");
    assert.equal(cdp.elsewhere, "all");
    assert.deepEqual(cdp.crumbs, ["5 positions", "Polaris", "OpenGOLDp · Position #93277"]);
    assert.equal(cdp.back, 0, "the trail replaces Back");
    assert.deepEqual(cdp.protocolMenu, protocolRows("cdp"));
    assert.deepEqual(cdp.positionsMenu, [
      `Aave V3 -> /wallet/${W}?protocol=aave-v3`,
      `Liquity V2 -> /wallet/${W}?protocol=liquity-v2`,
      `Polaris -> /wallet/${W}?protocol=polaris`,
    ]);
    assert.deepEqual(cdp.rowLabels, [
      "Aave V3: open position",
      "Liquity V2: open, closed and liquidated positions",
      "Polaris: open and closed positions",
    ]);
    // The Liquity page's menu: unchanged, no Polaris row.
    assert.ok(!liquity.positionsMenu.some((r) => r.startsWith("Polaris")));

    const peth = await trailText(page, "polaris-peth");
    assert.deepEqual(peth.crumbs, ["5 positions", "Polaris", "pETH account"]);
    assert.equal(peth.elsewhere, "all");
    assert.deepEqual(peth.protocolMenu, protocolRows("peth"));

    const map = await trailText(page, "polaris-map");
    assert.deepEqual(map.crumbs, ["5 positions", "Polaris", "Polaris map"]);
    assert.equal(map.back, 0);
    assert.deepEqual(map.protocolMenu, protocolRows("map"), "?market= keeps the map ticked");

    // No Polaris rows: the map and the pETH account; the wallet's one
    // Aave V3 account counted.
    const bare = await trailText(page, "polaris-bare");
    assert.deepEqual(bare.crumbs, ["1 position", "Polaris", "Polaris map"]);
    assert.deepEqual(bare.protocolMenu, [
      "Polaris map ✓",
      "---",
      `pETH account -> /sepolia/polaris/peth/${BARE_WALLET}`,
    ]);
    // A group holding only the pETH account, which has no status: its count.
    assert.deepEqual(bare.rowLabels, ["Aave V3: open position", "Polaris: 1 position"]);

    // Nothing counted: no first crumb, as a page whose position is the
    // wallet's only one.
    const empty = await trailText(page, "polaris-empty");
    assert.deepEqual(empty.crumbs, ["Polaris", "Polaris map"]);

    // A failed summary read: no trail, and no Back, as on any family (Miles,
    // 14 Dec 2026): the address opens the wallet dashboard.
    await page.evaluate(() => window.probe.render("polaris-failed"));
    await page.waitForSelector("[data-position-wallet-row]");
    await page.waitForFunction(() => !document.querySelector("[data-wallet-positions-pending]"));
    await page.waitForTimeout(100);
    assert.equal(await page.locator("[data-wallet-trail]").count(), 0, "no trail");
    assert.equal(await page.locator("[data-back-row] button").count(), 0, "no Back");
    assert.equal(await page.locator("[data-wallet-dashboard-link]").count(), 1, "the address links the dashboard");
    await page.evaluate(() => window.probe.render(null));
  } finally {
    await browser.close();
  }
});

test("with Include testnets off, the Polaris trail's rows are gone (ui-jobs 952)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      local: { "rails-include-testnets": "0" },
      json: { [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY },
    });
    await page.evaluate(() => window.probe.render("polaris-cdp"));
    await page.waitForSelector("[data-wallet-positions-menu]");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("[data-wallet-protocol-menu]").count(), 0, "no Polaris protocol crumb");
    await page.locator("[data-wallet-positions-menu] > button").click();
    await page.waitForSelector("[role=menu]");
    const rows = await page.locator("[role=menu] [role=menuitem]").allInnerTexts();
    assert.ok(rows.length > 0 && !rows.some((r) => /Polaris/.test(r)), `no Polaris row: ${rows.join(" | ")}`);
  } finally {
    await browser.close();
  }
});
