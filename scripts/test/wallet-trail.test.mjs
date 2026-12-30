// The wallet heading's protocol row is shared by every
// family: a Liquity V2 Trove page's and an Aave V3 account page's heading,
// with no protocol menu (the name is plain text) and
// the address menu's positions (H13.2), drawn in a
// browser (dom-harness.mjs) from one summary answer, match the snapshot.
// UPDATE_SNAPSHOTS=1 writes the snapshot. Skipped without a launchable
// Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { bundle, launch, openPage, REPO } from "./dom-harness.mjs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const { TRAIL_SUMMARY, TRAIL_WALLET } = await import("./wallet-trail.cases.ts");
const SNAPSHOT = path.join(REPO, "scripts/fixtures/wallet-trail/header-snapshots.json");

const html = `<!doctype html><html><head></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;

/** The markup with React's generated ids made stable, and the heights the
 *  heading's stack measures in the browser left out. */
const stable = (s) =>
  s
    .replace(/_r_[0-9a-z]+_/g, "_r_")
    .replace(/«r[0-9a-z]+»/g, "«r»")
    .replace(/ style="--stack-[^"]*"/g, "");

/** The pill's trigger and the protocol name's: the menus the row opens. */
const MENUS = [
  ["positionsMenu", "[data-wallet-address-trigger]"],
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
    await page.waitForSelector(key === "positionsMenu" ? "[role=menu] [data-wallet-positions-menu]" : "[role=menu]");
    if (key === "positionsMenu")
      await page.waitForSelector(
        '[role=menu] [data-wallet-elsewhere-rows]:not([data-wallet-elsewhere-rows="reading"])',
      );
    out[key] = stable(await page.locator("[role=menu]").evaluate((e) => e.outerHTML));
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=menu]", { state: "detached" });
  }
  await page.evaluate(() => window.probe.render(null));
  return out;
}

test("the Liquity V2 and Aave V3 headings, their wallet group, position heading and menus, as in the snapshot", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: {
        [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY,
        [`/api/chain/wallet/${TRAIL_WALLET}/pendle`]: { open: 0, failed: false },
        [`/api/chain/wallet/${TRAIL_WALLET}/elsewhere`]: {
          rows: [{ id: "cow", name: "CoW", href: `/ethereum/cow/${TRAIL_WALLET}`, words: "3 trades", open: false }],
          unread: [],
          notRead: [],
        },
      },
    });
    const got = { liquity: await capture(page, "liquity"), aave: await capture(page, "aave") };
    assert.match(got.liquity.heading, /data-position-heading="position"/);
    // The protocol name opens no menu: it is plain text.
    assert.equal(got.liquity.protocolMenu, null);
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
  // The protocol's name, then the position words shown, where drawn; the h1's
  // words for a screen reader alone (the protocol's name before the
  // position's) left out.
  const crumbs = await page.locator("[data-wallet-trail-protocol], [data-wallet-trail-position]").evaluateAll((ls) =>
    ls.map((l) => {
      const c = l.cloneNode(true);
      for (const s of c.querySelectorAll(".sr-only")) s.remove();
      return c.textContent.replace(/\s+/g, " ").trim();
    }),
  );
  const out = { crumbs, back: await page.locator("[data-back-row] button").count() };
  const rowText = (c) =>
    `${c.textContent.replace(/\s+/g, " ").trim()}${c.getAttribute("aria-current") === "page" ? " ✓" : ""}${c.tagName === "A" ? ` -> ${c.getAttribute("href")}` : ""}`;
  for (const [key, sel] of MENUS) {
    if ((await page.locator(sel).count()) === 0) continue;
    await page.locator(sel).click();
    await page.waitForSelector("[role=menu]");
    if (key === "positionsMenu") {
      await page.waitForSelector('[data-wallet-positions-line="reading"]', { state: "detached" });
      // The address menu always opens; its protocols' rows only where the
      // summary lists positions.
      const group = page.locator("[role=menu] [data-wallet-positions-menu]");
      if ((await group.count()) === 0) out[key] = null;
      else out.elsewhere = await group.getAttribute("data-wallet-elsewhere");
      if (out[key] !== null) {
        out[key] = await group.locator("[role=menuitem]").evaluateAll((rs, f) => rs.map(eval(f)), rowText.toString());
        out.rowLabels = await page
          .locator("[role=menu] [data-wallet-protocol-row]")
          .evaluateAll((rs) => rs.map((r) => r.getAttribute("aria-label")));
      }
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

test("Polaris pages on the shared heading: Polaris over the position, no protocol menu, the wallet's protocols in the address menu", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  const { BARE_SUMMARY, BARE_WALLET, EMPTY_SUMMARY, EMPTY_WALLET, FAILED_WALLET } = await import(
    "./wallet-trail.cases.ts"
  );
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    // Testnets are off by default (ui-jobs 1040); Polaris's trail shows with them on.
    const { page } = await openPage(browser, {
      html,
      js,
      local: { "rails-include-testnets": "1" },
      json: {
        [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY,
        [`/api/chain/wallet/${BARE_WALLET}/summary`]: BARE_SUMMARY,
        [`/api/chain/wallet/${EMPTY_WALLET}/summary`]: EMPTY_SUMMARY,
        // The route's answer to a failed read: its error, no positions.
        [`/api/chain/wallet/${FAILED_WALLET}/summary`]: { address: FAILED_WALLET, error: "no answer", positions: [] },
      },
    });
    const W = TRAIL_WALLET;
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
    assert.deepEqual(cdp.crumbs, ["Polaris", "GOLDpID 93277"]);
    assert.equal(cdp.back, 0, "the heading replaces Back");
    assert.equal(cdp.protocolMenu, undefined, "no protocol menu");
    // Its one Aave V3 account opens; a protocol with several, the wallet's page there.
    assert.deepEqual(cdp.positionsMenu, [
      `Aave V3 -> /ethereum/aave-v3/${W}`,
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
    assert.equal(peth.protocolMenu, undefined, "no protocol menu");

    const map = await trailText(page, "polaris-map");
    assert.deepEqual(map.crumbs, ["Polaris", "Polaris map"]);
    assert.equal(
      await page.locator("[data-position-heading-menu]").count(),
      0,
      "a map page's heading draws no share button",
    );
    assert.equal(map.back, 0);
    assert.equal(map.protocolMenu, undefined, "no protocol menu");

    // No Polaris rows; the wallet's one Aave V3 account counted.
    const bare = await trailText(page, "polaris-bare");
    assert.deepEqual(bare.crumbs, ["Polaris", "Polaris map"]);
    assert.equal(bare.protocolMenu, undefined, "no protocol menu");

    // Nothing counted: the row as on any map page.
    const empty = await trailText(page, "polaris-empty");
    assert.deepEqual(empty.crumbs, ["Polaris", "Polaris map"]);

    // A failed summary read: the row names the protocol and the map with no
    // menus, and no Back, as on any family (Miles, 14 Dec 2026): the facehash
    // opens the wallet dashboard.
    await page.evaluate(() => window.probe.render("polaris-failed"));
    await page.waitForSelector("[data-position-wallet-row]");
    await page.waitForTimeout(300);
    assert.equal(await page.locator("[data-wallet-protocol-menu]").count(), 0, "no protocol menu");
    assert.equal(await page.locator("[data-position-heading-menu]").count(), 0, "no share button");
    assert.equal(await page.locator("[data-back-row] button").count(), 0, "no Back");
    assert.equal(await page.locator("[data-wallet-facehash-link]").count(), 1, "the facehash links the dashboard");
    await page.evaluate(() => window.probe.render(null));
  } finally {
    await browser.close();
  }
});

test("with Include testnets off (the default), the Polaris rows are gone from the heading's menus (ui-jobs 952, 1040)", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, {
      html,
      js,
      json: { [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY },
    });
    await page.evaluate(() => window.probe.render("polaris-cdp"));
    await page.waitForSelector("[data-wallet-address-trigger]");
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

test("a first view's row reads its name by the card's rule: the same segments, no status dot (ui-jobs 1066)", async (t) => {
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
        .map((c) => c.replace(/ID\. The ID, explained/g, "").replace(/(\S+)\. \1, explained/g, ""));
    const trove = await after("liquity-first");
    assert.deepEqual(trove, await after("liquity"));
    // The markup holds both cuts; the page shows one, by its width.
    assert.match(trove[0], /^WETH\d{6}…\d{4}\d{10}…\d{8}$/, "the collateral and the ID, cut 6…4 and 10…8");
    assert.deepEqual(await after("aave-first"), await after("aave"));
    assert.deepEqual(await after("aave-first"), ["Core"]);
    // Sky's card and first view name the account by its savings token.
    assert.deepEqual(await after("sky-first"), await after("sky"));
    assert.deepEqual(await after("sky-first"), ["sUSDS"]);
  } finally {
    await browser.close();
  }
});

test("an event page's heading names its position from the page's own read, linked back to it", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    // The summary route answers nothing: the heading does not wait for it.
    const { page } = await openPage(browser, { html, js, json: {} });
    const heading = async (name) => {
      await page.evaluate((n) => window.probe.render(n), name);
      const at = page.locator("[data-position-heading]");
      const out =
        (await at.count()) === 0
          ? null
          : [await at.locator("a").textContent(), await at.locator("a").getAttribute("href")];
      const held = await page.locator("[data-position-heading-reserve]").count();
      await page.evaluate(() => window.probe.render(null));
      return { out, held };
    };
    const { TROVE } = await import("./wallet-trail.cases.ts");
    const W = TRAIL_WALLET;
    assert.deepEqual((await heading("event-trove")).out, [
      "WETH · Trove 224125…27592241250000…00002759",
      `/base/basedollar/weth/${TROVE}`,
    ]);
    // The market is kept, the list's order is not.
    assert.deepEqual((await heading("event-market")).out, ["Core", `/base/seamless/${W}?market=core`]);
    // An event's address that opens the position's page has the position's heading.
    // PWN's is under its wallet's: the overview names the loan, whose `?loan=`
    // the address keeps (position-copy-event-links.test.mjs).
    assert.equal((await heading("event-aave")).out, null);
    assert.equal((await heading("event-loan")).out, null);
    assert.equal((await heading("event-vault")).out, null);
    assert.deepEqual((await heading("event-one-market")).out, ["Base", `/base/seamless/${W}`]);
    // While the page reads the market, the line is held for it.
    assert.deepEqual(await heading("event-reading"), { out: null, held: 1 });
  } finally {
    await browser.close();
  }
});

test("a wallet's page in one protocol names the protocol and counts what it holds there", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, { html, js, json: {} });
    const heading = async (name) => {
      await page.evaluate((n) => window.probe.render(n), name);
      await page.waitForSelector("[data-protocol-line]");
      const out = {
        h1: await page.locator("h1").allTextContents(),
        shares: await page.locator("[data-position-heading=wallet] [data-position-heading-menu] button").count(),
        rows: await page.locator("[data-stack-row]").count(),
      };
      await page.evaluate(() => window.probe.render(null));
      return out;
    };
    const held = await heading("wallet-held");
    assert.deepEqual([held.h1, held.shares], [["Pendle: 3 positions · 2 open"], 1]);
    // No count known: the protocol is the page's h1, and no line is held for one.
    const unread = await heading("wallet-unread");
    assert.deepEqual([unread.h1, unread.shares], [["Uniswap V3"], 0]);
    assert.equal(unread.rows, held.rows - 1);
    // Base hands no count, and keeps the wallet group.
    assert.equal((await heading("wallet-group")).rows, 0);
  } finally {
    await browser.close();
  }
});

test("every page with an event route names its position to the heading", () => {
  const heads = execFileSync("git", ["grep", "-lE", "<DetailTopRow", "--", "app", "components"], {
    cwd: REPO,
    encoding: "utf8",
  })
    .trim()
    .split("\n");
  const missing = heads.filter((f) => {
    const src = readFileSync(path.join(REPO, f), "utf8");
    return /eventId|onEventPage/.test(src) && !/\bposition: /.test(src);
  });
  // Polaris is frozen: its heading reads the wallet summary for the name.
  assert.deepEqual(
    missing.filter((f) => !f.includes("/polaris/") && f !== "components/shared/detail-back-row.tsx"),
    [],
  );
});

/** The summary requests a page has made. */
function summaryReads(page) {
  const seen = [];
  page.on("request", (r) => {
    if (r.url().includes("/summary")) seen.push(r.url());
  });
  return seen;
}

test("a position page reads the wallet's positions when the reader reaches for the address menu, once", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  const TRIGGER = "[data-wallet-address-trigger]";
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const json = { [`/api/chain/wallet/${TRAIL_WALLET}/summary`]: TRAIL_SUMMARY };
    const reach = {
      "the mouse over it": (page) => page.locator(TRIGGER).hover(),
      "the keyboard on it": (page) => page.locator(TRIGGER).focus(),
      "a press": (page) => page.locator(TRIGGER).click(),
    };
    for (const [how, act] of Object.entries(reach)) {
      const { page, ctx } = await openPage(browser, { html, js, json });
      const reads = summaryReads(page);
      await page.evaluate(() => window.probe.render("aave"));
      await page.waitForSelector("[data-wallet-trail-position]");
      await page.waitForTimeout(200);
      assert.equal(reads.length, 0, "nothing is read as the page opens");
      const header = () => page.locator("[data-heading-row]").innerText();
      const before = await header();
      await act(page);
      await page.waitForTimeout(100);
      assert.equal(reads.length, 1, how);
      assert.equal((await page.locator("[role=menu]").count()) > 0, how === "a press");
      if (how !== "a press") {
        assert.equal(await header(), before, "the header stays as it was drawn");
        await page.locator(TRIGGER).click();
      }
      await page.waitForSelector("[role=menu] [data-wallet-protocol-row]");
      await page.keyboard.press("Escape");
      await page.waitForSelector("[role=menu]", { state: "detached" });
      assert.equal(await header(), before);
      await page.locator(TRIGGER).click();
      await page.waitForSelector("[role=menu] [data-wallet-protocol-row]");
      assert.equal(reads.length, 1, "opened again: no second read");
      await ctx.close();
    }
    // A finger that scrolls past asks nothing; a tap does.
    const { page, ctx } = await openPage(browser, { html, js, json, hasTouch: true });
    const reads = summaryReads(page);
    await page.evaluate(() => window.probe.render("aave"));
    await page.locator(TRIGGER).dispatchEvent("pointerover", { pointerType: "touch" });
    await page.waitForTimeout(100);
    assert.equal(reads.length, 0);
    await page.locator(TRIGGER).tap();
    await page.waitForSelector("[role=menu] [data-wallet-protocol-row]");
    assert.equal(reads.length, 1);
    await ctx.close();
  } finally {
    await browser.close();
  }
});

test("the address menu says it is reading, that nothing else is there, or that the read failed", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  const { BARE_SUMMARY, BARE_WALLET } = await import("./wallet-trail.cases.ts");
  const line = (page) => page.locator("[role=menu] [data-wallet-positions-line]");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const summary = `/api/chain/wallet/${TRAIL_WALLET}/summary`;
    const json = {
      [`/api/chain/wallet/${BARE_WALLET}/summary`]: BARE_SUMMARY,
      [`/api/chain/wallet/${BARE_WALLET}/elsewhere`]: { rows: [], unread: [], notRead: [] },
      [`/api/chain/wallet/${BARE_WALLET}/pendle`]: { open: 0, failed: false },
      [`/api/chain/wallet/${TRAIL_WALLET}/pendle`]: { open: 2, failed: false },
      [`/api/chain/wallet/${TRAIL_WALLET}/elsewhere`]: {
        rows: [{ id: "cow", name: "CoW", href: `/ethereum/cow/${TRAIL_WALLET}`, words: "3 trades", open: false }],
        unread: ["Balancer V3 on Ethereum"],
        notRead: [{ id: "lido", name: "Lido", href: `/ethereum/lido/${TRAIL_WALLET}` }],
      },
    };
    const { page } = await openPage(browser, { html, js, json });
    // Held open until the test lets the first answer go.
    let release;
    const held = new Promise((r) => (release = r));
    await page.route(`**${summary}`, async (r) => {
      await held;
      await r.fallback();
    });
    await page.evaluate(() => window.probe.render("aave"));
    await page.locator("[data-wallet-address-trigger]").click();
    assert.match(await line(page).innerText(), /Reading the wallet’s positions…/);
    release();
    await page.waitForSelector('[data-wallet-positions-line="unread"]');
    assert.match(await line(page).innerText(), /The positions could not be read\./);
    json[summary] = TRAIL_SUMMARY;
    await line(page).getByRole("button", { name: "Try again" }).click();
    await page.waitForSelector("[role=menu] [data-wallet-protocol-row]");
    // After the protocols: what no wallet table lists, what did not answer, and
    // the explorers no read covers. The dashboard row is gone, its places listed.
    const elsewhere = page.locator("[role=menu] [data-wallet-elsewhere-rows]");
    await page.waitForSelector('[data-wallet-elsewhere-rows="2"]');
    assert.deepEqual(
      await elsewhere
        .locator("[data-wallet-elsewhere-row]")
        .evaluateAll((rows) => rows.map((r) => r.getAttribute("href")).sort()),
      [`/ethereum/cow/${TRAIL_WALLET}`, `/ethereum/pendle/${TRAIL_WALLET}`],
    );
    assert.match(
      await elsewhere.innerText(),
      /Balancer V3 on Ethereum could not be read\.[\s\S]*Not read here: Lido\./,
    );
    assert.equal(await page.locator("[role=menu]").getByText("Wallet dashboard").count(), 0);
    await page.evaluate(() => window.probe.render("aave-bare"));
    await page.locator("[data-wallet-address-trigger]").click();
    await page.waitForSelector('[data-wallet-elsewhere-rows="0"]');
    assert.match(await elsewhere.innerText(), /No other positions\./);
  } finally {
    await browser.close();
  }
});

test("an address drawn as a link, and an event page that names its position, read no positions", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("wallet-trail.dom.tsx");
    const { page } = await openPage(browser, { html, js, json: {} });
    const reads = summaryReads(page);
    for (const name of ["pill", "event-aave", "event-reading"]) {
      await page.evaluate((n) => window.probe.render(n), name);
      await page.waitForSelector("[data-position-wallet-row]");
      await page.waitForTimeout(150);
      assert.equal(reads.length, 0, name);
    }
    await page.evaluate(() => window.probe.render("event-summary"));
    await page.waitForTimeout(150);
    assert.equal(reads.length, 1, "a page that names none reads the summary for it");
  } finally {
    await browser.close();
  }
});
