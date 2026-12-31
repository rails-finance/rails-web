// The listing verifier's reader (scripts/verify/lib/listing-status.mjs) finds
// each row's status in every family's table (positions-table-phone.dom.tsx) and
// on the wallet page's sample (wallet-tables.render.mjs), drawn in a browser
// with the app's stylesheet at 390 and 1280. Skipped without a launchable
// Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { bundle, launch, openPage, REPO, stylesheet } from "./dom-harness.mjs";
import { readPills, readWalletView, STATUS_WORDS } from "../verify/lib/listing-status.mjs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { POSITION_STATUS } = await import("../../lib/shared/positions-table-words.ts");

const WIDTHS = [390, 1280];
const ROWS = "tr[data-position-row]";
const shell = (css, body) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;

test("the reader knows every word a table's status can be", () => {
  const words = Object.values(POSITION_STATUS).map((s) => s.word.toUpperCase());
  assert.deepEqual(
    words.filter((w) => !STATUS_WORDS.includes(w)),
    [],
  );
});

test("a listing's open, closed and liquidated rows are read apart at both widths", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const [css, js] = await Promise.all([stylesheet(["../components/shared"]), bundle("positions-table-phone.dom.tsx")]);
  const html = shell(css, `<div id="root"></div><script src="/bundle.js"></script>`);
  const { page } = await openPage(browser, { html, js, viewport: { width: 390, height: 844 } });
  const names = await page.evaluate(() => window.probe.names);
  // Their rows hold one status whatever is asked for.
  const drawn = names.filter((n) => !/^morpho, /.test(n));
  assert.ok(drawn.length >= 20, String(drawn.length));
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of drawn) {
      // A paused chain's table has no phone columns.
      if (width === 390 && name === "morpho-base") continue;
      await page.evaluate((n) => window.probe.statuses(n, ["open", "closed", "liquidated"]), name);
      if (process.env.TABLE_SHOTS)
        await page.screenshot({
          path: `${process.env.TABLE_SHOTS}/${name}-${width}.png`,
          clip: { x: 0, y: 0, width, height: 260 },
        });
      const third = name === "frankencoin" ? "DENIED" : "LIQUIDATED";
      assert.deepEqual(await readPills(page, ROWS), ["OPEN", "CLOSED", third], `${name} at ${width}`);
    }
    await page.evaluate(() => window.probe.render("morpho, unread", 2));
    assert.deepEqual(await readPills(page, ROWS), ["NOT LOADED", "OPEN"], `an unread row at ${width}`);
  }
});

test("the wallet page's rows are read with their words, and as one protocol's", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("Chromium does not start here");
  t.after(() => browser.close());
  const drawn = JSON.parse(
    execFileSync(
      process.execPath,
      ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/wallet-tables.render.mjs"],
      { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
    ),
  );
  const css = await stylesheet(["../components/shared", "../components/wallet"]);
  const read = async (body, slug) => {
    const { ctx, page } = await openPage(browser, { html: shell(css, body), viewport: { width: 1280, height: 844 } });
    const out = [await readPills(page, `[data-wallet-position][data-family="${slug}"]`), await readWalletView(page)];
    await ctx.close();
    return out;
  };
  // A closed row whose title is the block it was found empty at.
  assert.deepEqual((await read(drawn.emptied, "aave-v3"))[0], ["CLOSED"]);
  assert.deepEqual((await read(drawn.passedOn, "makerdao"))[0], ["PASSED ON"]);
  // Where the verifier's search for a Trove's holder lands.
  const [troves, view] = await read(drawn.troves, "liquity-v2");
  assert.deepEqual([...new Set(troves)].sort(), ["AT RISK", "CLOSED", "DORMANT", "LIQUIDATED", "OPEN", "PASSED ON"]);
  assert.deepEqual([view.heading, view.rowsOf], ["Liquity V2", ["liquity-v2"]]);
  for (const [slug, body] of Object.entries(drawn.pages)) {
    const [pills, view] = await read(body, slug);
    assert.ok(pills.length > 0 && pills.every((p) => p != null), `${slug}: ${pills.join()}`);
    assert.deepEqual(view.rowsOf, [slug]);
    assert.ok(view.heading, `${slug} names its protocol`);
  }
});
