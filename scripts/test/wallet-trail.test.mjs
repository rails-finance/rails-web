// The wallet heading's protocol row (ui-jobs 1066) is shared by every
// family: a Liquity V2 Trove page's and an Aave V3 account page's heading,
// the protocol menu (H13.5) and the ⋯ pill's positions (H13.2), drawn in a
// browser (dom-harness.mjs) from one summary answer, match the snapshot.
// UPDATE_SNAPSHOTS=1 writes the snapshot. Skipped without a launchable
// Chromium, a failure with REQUIRE_BROWSER=1.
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

/** The pill's trigger and the protocol name's: the menus the row opens. */
const MENUS = [
  ["positionsMenu", "[data-protocol-row-menu] button[aria-haspopup]"],
  ["protocolMenu", "[data-wallet-protocol-menu] > button"],
];

/** The case's heading, then each of the row's menus opened in turn. */
async function capture(page, name) {
  await page.evaluate((n) => window.probe.render(n), name);
  await page.waitForSelector("[data-wallet-trail-protocol]");
  await page.waitForSelector("[data-wallet-trail-position]");
  await page.waitForTimeout(50);
  const out = { heading: stable(await page.locator("[data-position-wallet-row]").evaluate((e) => e.outerHTML)) };
  out.row = stable(await page.locator("[data-heading-row]").evaluate((e) => e.outerHTML));
  for (const [key, sel] of MENUS) {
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

test("the Liquity V2 and Aave V3 headings, their protocol row and its menus, as in the snapshot", async (t) => {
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
    assert.match(got.liquity.heading, /data-protocol-row=""/);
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

/** A case's row as text: each crumb, then each menu's rows. */
async function trailText(page, name) {
  await page.evaluate((n) => window.probe.render(n), name);
  await page.waitForSelector("[data-wallet-trail-position]");
  await page.waitForTimeout(50);
  const crumbs = await page
    .locator("[data-wallet-trail] ol > li")
    .evaluateAll((ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim()));
  const out = { crumbs, back: await page.locator("[data-back-row] button").count() };
  const rowText = (c) =>
    `${c.textContent.replace(/\s+/g, " ").trim()}${c.getAttribute("aria-current") === "page" ? " ✓" : ""}${c.tagName === "A" ? ` -> ${c.getAttribute("href")}` : ""}`;
  for (const [key, sel] of MENUS) {
    if ((await page.locator(sel).count()) === 0) continue;
    await page.locator(sel).click();
    await page.waitForSelector("[role=menu]");
    if (key === "positionsMenu") {
      const group = page.locator("[role=menu] [data-wallet-positions-menu]");
      out.elsewhere = await group.getAttribute("data-wallet-elsewhere");
      out[key] = await group.locator("[role=menuitem]").evaluateAll((rs, f) => rs.map(eval(f)), rowText.toString());
      out.rowLabels = await page
        .locator("[role=menu] [data-wallet-protocol-row]")
        .evaluateAll((rs) => rs.map((r) => r.getAttribute("aria-label")));
    } else
      out[key] = await page
        .locator("[role=menu]")
        .evaluate(
          (m, f) => [...m.children].map((c) => (c.getAttribute("role") === "separator" ? "---" : eval(f)(c))),
          rowText.toString(),
        );
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=menu]", { state: "detached" });
  }
  await page.evaluate(() => window.probe.render(null));
  return out;
}

test("Polaris pages on the shared row: Polaris ⟩ position, the map first in the protocol menu, the wallet's protocols in the pill", async (t) => {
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
    // The pill lists the wallet's protocols, as on the Liquity page of the
    // same wallet: Polaris listed among them, not counted. The card names
    // the position, its status dot's word before the last segment.
    const liquity = await trailText(page, "liquity");
    assert.equal(liquity.crumbs[0], "Liquity V2");
    // The page is among the count on the Liquity page; the Polaris page's
    // position is listed, not counted.
    assert.equal(liquity.elsewhere, "others");
    assert.equal(cdp.elsewhere, "all");
    assert.deepEqual(cdp.crumbs, ["Polaris", "GOLDp", "OpenPosition #93277"]);
    assert.equal(cdp.back, 0, "the row replaces Back");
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
    assert.deepEqual(peth.crumbs, ["Polaris", "pETH account"]);
    assert.equal(peth.elsewhere, "all");
    assert.deepEqual(peth.protocolMenu, protocolRows("peth"));

    const map = await trailText(page, "polaris-map");
    assert.deepEqual(map.crumbs, ["Polaris", "Polaris map"]);
    assert.equal(map.positionsMenu, undefined, "a map page's short row draws no pill");
    assert.equal(map.back, 0);
    assert.deepEqual(map.protocolMenu, protocolRows("map"), "?market= keeps the map ticked");

    // No Polaris rows: the map and the pETH account; the wallet's one
    // Aave V3 account counted.
    const bare = await trailText(page, "polaris-bare");
    assert.deepEqual(bare.crumbs, ["Polaris", "Polaris map"]);
    assert.deepEqual(bare.protocolMenu, [
      "Polaris map ✓",
      "---",
      `pETH account -> /sepolia/polaris/peth/${BARE_WALLET}`,
    ]);

    // Nothing counted: the row as on any map page.
    const empty = await trailText(page, "polaris-empty");
    assert.deepEqual(empty.crumbs, ["Polaris", "Polaris map"]);

    // A failed summary read: the row names the protocol and the map with no
    // menus, and no Back, as on any family (Miles, 14 Dec 2026): the address
    // opens the wallet dashboard.
    await page.evaluate(() => window.probe.render("polaris-failed"));
    await page.waitForSelector("[data-position-wallet-row]");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("[data-wallet-protocol-menu]").count(), 0, "no protocol menu");
    assert.equal(await page.locator("[data-protocol-row-menu]").count(), 0, "no pill");
    assert.equal(await page.locator("[data-back-row] button").count(), 0, "no Back");
    assert.equal(await page.locator("[data-wallet-dashboard-link]").count(), 1, "the address links the dashboard");
    await page.evaluate(() => window.probe.render(null));
  } finally {
    await browser.close();
  }
});

test("with Include testnets off, the Polaris rows are gone from the row's menus (ui-jobs 952)", async (t) => {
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
    await page.waitForSelector("[data-protocol-row-menu]");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("[data-wallet-protocol-menu]").count(), 0, "no Polaris protocol menu");
    await page.locator(MENUS[0][1]).click();
    await page.waitForSelector("[role=menu] [data-wallet-positions-menu]");
    const rows = await page.locator("[role=menu] [data-wallet-positions-menu] [role=menuitem]").allInnerTexts();
    assert.ok(rows.length > 0 && !rows.some((r) => /Polaris/.test(r)), `no Polaris row: ${rows.join(" | ")}`);
  } finally {
    await browser.close();
  }
});

test("a first view's row reads its name by the card's rule: the same segments, the dot before the last (ui-jobs 1066)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: { [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY },
    });
    // The crumbs after the protocol, the first view's tips' words (a
    // screen reader's, in the tip's label) left out.
    const after = async (name) =>
      (await trailText(page, name)).crumbs
        .slice(1)
        .map((c) => c.replace(/ID\. The ID, explained$/, "").replace(/(\S+)\. \1, explained$/, ""));
    const trove = await after("liquity-first");
    assert.deepEqual(trove, await after("liquity"));
    assert.equal(trove.length, 2, "the collateral and the ID, a › between them");
    assert.match(trove[1], /^Open\d{6}…\d{4}$/, "the dot before the ID, cut 6…4");
    assert.deepEqual(await after("aave-first"), await after("aave"));
    assert.deepEqual(await after("aave-first"), ["OpenCore"]);
    // Sky's card names its account by its chain; the first view now does too.
    assert.deepEqual(await after("sky-first"), await after("sky"));
    assert.deepEqual(await after("sky-first"), ["OpenEthereum"]);
  } finally {
    await browser.close();
  }
});
