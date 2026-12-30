// A linked row drawn as a card opens its page wherever it is pressed (ui-jobs
// 1359): the name cell's cover has the card's box on every linked table the app
// stacks, and the controls a card holds stand over it. In Chromium and WebKit.
// Run: npm test
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { bundle, launch, openPage, REPO, shell, stylesheet } from "./dom-harness.mjs";

const [chromium, webkit] = await Promise.all([launch("chromium"), launch("webkit")]);
const some = chromium ?? webkit;
const js = some ? await bundle("linked-cards.dom.tsx") : null;
const html = some
  ? shell(await stylesheet(["../components", "../app", "../lib"])).replace(
      "<head>",
      '<head><meta name="viewport" content="width=device-width">',
    )
  : null;
after(() => Promise.all([chromium?.close(), webkit?.close()]));

// ── Every linked table the app stacks, read from its source ──────────────────

const sources = ["components", "app"].flatMap((dir) =>
  readdirSync(path.join(REPO, dir), { recursive: true })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => path.join(dir, f)),
);
const text = (file) => readFileSync(path.join(REPO, file), "utf8");
/** A class list kept in a constant, in the file or in the shared grammar. */
const constantIn = (name, code) =>
  [code, text("lib/shared/ui-grammar.ts")]
    .map((s) => s.match(new RegExp(`const ${name}\\s*(?::[^=]+)?=\\s*["'\`]([^"'\`]*)`))?.[1])
    .find((v) => v != null);

/** An attribute's words: every string it can hold, each branch's at once. */
const words = (attr, code) => {
  const out = [];
  const visit = (n) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)) out.push(n.text);
    else if (ts.isIdentifier(n)) out.push(constantIn(n.text, code) ?? "");
    ts.forEachChild(n, visit);
  };
  if (attr?.initializer) visit(attr.initializer);
  return out.join(" ").trim() || undefined;
};

/** Each file's stacked tables and its linked rows' name cells. */
const linkedTables = sources.flatMap((file) => {
  const code = text(file);
  if (!/<DataTableRow\b/.test(code) || !/<DataTable\b/.test(code)) return [];
  const tables = [];
  const rows = [];
  const visit = (n) => {
    if (ts.isJsxElement(n)) {
      const tag = n.openingElement.tagName.getText();
      const attrs = Object.fromEntries(
        n.openingElement.attributes.properties.filter(ts.isJsxAttribute).map((a) => [a.name.getText(), a]),
      );
      if (tag === "DataTable" && attrs.stacked)
        tables.push({
          stackBelow: words(attrs.stackBelow, code),
          compact: Boolean(attrs.compact),
          className: words(attrs.className, code),
          tableClassName: words(attrs.tableClassName, code),
        });
      if (tag === "DataTableRow" && attrs.href) {
        const names = [];
        const find = (m) => {
          if (ts.isJsxOpeningElement(m) && m.tagName.getText() === "DataTableCell") {
            const own = Object.fromEntries(
              m.attributes.properties.filter(ts.isJsxAttribute).map((a) => [a.name.getText(), a]),
            );
            if (own.rowHeader)
              names.push({
                className: words(own.className, code),
                sticky: words(own.sticky, code),
                valign: words(own.valign, code),
              });
          }
          ts.forEachChild(m, find);
        };
        find(n);
        for (const name of names) rows.push({ row: words(attrs.className, code) ?? "", name });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return tables.flatMap((table) => rows.map((r) => ({ file, table, ...r })));
});

const NAMED = [
  "components/shared/positions-table.tsx",
  "components/shared/bookmark-list.tsx",
  "components/shared/product/grouped-table.tsx",
  "components/shared/product/market-page.tsx",
  "components/shared/product/supplied-by-vaults.tsx",
  "components/protocol/aave-v4/aave-v4-hubs-page.tsx",
  "components/protocol/makerdao/makerdao-system-view.tsx",
  "components/protocol/pendle/pendle-roster.tsx",
  "components/vaults/vault-index-table.tsx",
  "components/vaults/vault-assets.tsx",
  "components/vaults/vault-who-holds.tsx",
  "components/vaults/vault-steward-record.tsx",
  "components/wallet/wallet-view.tsx",
  "components/assets/asset-oracles.tsx",
  "components/assets/assets-by-protocol.tsx",
  "components/protocols/protocol-index.tsx",
];

test("every linked table the app stacks is read from its source", () => {
  const found = new Set(linkedTables.map((t) => t.file));
  assert.deepEqual(
    NAMED.filter((f) => !found.has(f)),
    [],
  );
});

// ── In the browser ───────────────────────────────────────────────────────────

const open = async (browser, width, hasTouch = true) => {
  const { ctx, page } = await openPage(browser, { html, js, viewport: { width, height: 900 }, hasTouch });
  page.setDefaultTimeout(8000);
  return { page, done: () => ctx.close() };
};
/** What is under each point of the second card: its page's link, a control, or
 *  nothing, with a point of each. */
const under = (page) =>
  page.evaluate(() => {
    const tr = document.querySelectorAll("table.dt tbody > tr")[1];
    const href = tr.querySelector("[data-row-link]").getAttribute("href");
    const r = tr.getBoundingClientRect();
    const seen = { link: 0, control: 0, nothing: [] };
    // The hairline under the card is its border.
    for (let y = r.top + 0.5; y < r.top + tr.clientHeight; y += 2)
      for (let x = r.left + 0.5; x < r.right; x += 2) {
        const el = document.elementFromPoint(x, y);
        if (el?.closest("[data-row-cover], [data-row-link]")?.getAttribute("href") === href) seen.link++;
        else if (tr.contains(el) && el.closest("button, [role=button], [data-reveal-tip]")) seen.control++;
        else seen.nothing.push([Math.round(x - r.left), Math.round(y - r.top), el?.tagName]);
      }
    return { ...seen, nothing: seen.nothing.slice(0, 8), missed: seen.nothing.length };
  });
const opened = (page) => page.evaluate(() => window.probe.opened.splice(0));
/** The cell's own cover, as it was: what a press or a Tab did before. */
const AS_IT_WAS = 'table.dt-stacked > tbody > tr > [role="rowheader"] { position: relative !important; }';

for (const [name, browser] of [
  ["Chromium", chromium],
  ["WebKit", webkit],
]) {
  const opts = { skip: browser ? false : "the browser did not start" };

  test(`${name}: on every linked table, the name cell's cover has the card's box`, opts, async () => {
    for (const width of [390, 820]) {
      const { page, done } = await open(browser, width);
      for (const { file, ...drawn } of linkedTables) {
        if (width === 820 && drawn.table.stackBelow !== "lg") continue;
        await page.evaluate((d) => window.probe.draw(d), drawn);
        const boxes = await page.evaluate(() => {
          const tr = document.querySelectorAll("table.dt tbody > tr")[1];
          const r = tr.getBoundingClientRect();
          const c = tr.querySelector("[role=rowheader] > [data-row-cover]").getBoundingClientRect();
          const near = (a, b) => Math.abs(a - b) < 0.6;
          return {
            card: getComputedStyle(tr).display !== "table-row",
            same:
              near(c.left, r.left) && near(c.top, r.top) && near(c.right, r.right) && near(c.height, tr.clientHeight),
            boxes: [c, r].map((b) => [b.left, b.top, b.width, b.height]),
          };
        });
        assert.ok(boxes.card, `${file} at ${width}: its rows are cards`);
        assert.ok(boxes.same, `${file} at ${width}: ${JSON.stringify(boxes.boxes)}`);
        const at = await under(page);
        assert.equal(at.missed, 0, `${file} at ${width}: ${JSON.stringify(at)}`);
      }
      await done();
    }
  });

  test(
    `${name}: a tap or a click between a card's cells opens its page, and one on a control is the control's`,
    opts,
    async () => {
      for (const touch of [true, false]) {
        const { page, done } = await open(browser, 820, touch);
        const press = async (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        const middle = async (locator) => {
          const b = await locator.boundingBox();
          return [b.x + b.width / 2, b.y + b.height / 2];
        };
        const how = touch ? "a finger" : "a mouse";
        await page.evaluate(() => window.probe.positions());
        const at = await under(page);
        assert.equal(at.missed, 0, JSON.stringify(at));
        assert.ok(at.control > 0);
        const card = page.locator("table.dt tbody > tr").nth(1);
        const box = await card.boundingBox();
        // Between the halves, the top edge and the foot.
        for (const [x, y] of [
          [box.width / 2, box.height / 2],
          [box.width / 2, 2],
          [3, box.height - 4],
        ]) {
          await press(box.x + x, box.y + y);
          assert.deepEqual(await opened(page), ["/page/41"], `${how} at ${x}, ${y}`);
        }
        // The clock of an old price.
        const tips = card.locator("[data-reveal-tip]:visible");
        assert.ok((await tips.count()) >= 1, "a clock");
        for (let i = 0; i < (await tips.count()); i++) {
          await press(...(await middle(tips.nth(i))));
          await page.waitForSelector("[data-reveal-tip-bubble]");
          assert.deepEqual(await opened(page), [], `${how} on tip ${i}`);
          await page.keyboard.press("Escape");
          await page.waitForFunction(() => !document.querySelector("[data-reveal-tip-bubble]"));
        }
        await done();

        const plain = await open(browser, 390, touch);
        await plain.page.evaluate(() => window.probe.controls());
        const grid = await under(plain.page);
        assert.equal(grid.missed, 0, JSON.stringify(grid));
        const second = plain.page.locator("table.dt tbody > tr").nth(1);
        const tap = async (locator) => {
          const [x, y] = await middle(locator);
          await (touch ? plain.page.touchscreen.tap(x, y) : plain.page.mouse.click(x, y));
        };
        await tap(second.getByRole("button", { name: "Star" }));
        assert.equal(await plain.page.evaluate(() => window.probe.pressed), 1);
        await tap(second.locator("[data-reveal-tip]"));
        await plain.page.waitForSelector("[data-reveal-tip-bubble]");
        await plain.page.keyboard.press("Escape");
        await tap(second.getByRole("button", { name: "Actions for 2" }));
        await plain.page.waitForSelector("[role=menuitem]");
        assert.deepEqual(await opened(plain.page), [], `${how} on the controls`);
        await plain.done();
      }
    },
  );

  test(`${name}: an asset's icon opens the page where it has no tip, and still shows its title`, opts, async () => {
    const itsPage = `/page/0x${"b".repeat(40)}`;
    for (const [width, touch] of [
      [820, true],
      [820, false],
      [1280, false],
    ]) {
      const { page, done } = await open(browser, width, touch);
      await page.evaluate(() => window.probe.several());
      const row = page.locator("table.dt tbody > tr").nth(1);
      const icons = row.locator("[data-asset-cluster]:visible > span");
      assert.equal(await icons.count(), 5, "three icons and the count of the rest, then one");
      // No file is served, so each icon becomes its token's letter, with a title of its own.
      await page.waitForFunction(() => !document.querySelector("[data-asset-cluster] img"));
      const titles = [];
      for (let i = 0; i < 5; i++) {
        const b = await icons.nth(i).boundingBox();
        // Its right side, which the icon before it does not lie over.
        const [x, y] = [b.x + b.width - 6, b.y + b.height / 2];
        titles.push(
          await page.evaluate(
            ([x, y]) => {
              const own = document.elementFromPoint(x, y).closest("[title]");
              return [own?.title, own?.parentElement.closest("[title]")?.title];
            },
            [x, y],
          ),
        );
        await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
        assert.deepEqual(await opened(page), [itsPage], `icon ${i} at ${width}, ${touch ? "a finger" : "a mouse"}`);
      }
      const all = "wstETH, WBTC, USDC, DAI, LINK";
      assert.deepEqual(titles, [
        ["wstETH", all],
        ["WBTC", all],
        ["USDC", all],
        ["DAI, LINK", all],
        ["wstETH", "wstETH"],
      ]);
      const read = await row.ariaSnapshot();
      assert.ok(read.includes(`img "${all}"`), read);
      assert.equal(await page.locator("a a, button a").count(), 0, "no link inside a link or a button");
      if (!touch) {
        const asked = [];
        page.context().on("request", (r) => asked.push(new URL(r.url()).pathname));
        const inNewTab = async (locator) => {
          asked.length = 0;
          const b = await locator.boundingBox();
          await page.keyboard.down("ControlOrMeta");
          await page.mouse.click(b.x + b.width - 6, b.y + b.height / 2);
          await page.keyboard.up("ControlOrMeta");
          await page.waitForTimeout(500);
          return { asked: [...asked], here: await page.evaluate(() => location.pathname) };
        };
        const byLink = await inNewTab(row.locator("[data-row-link]"));
        assert.deepEqual(await inNewTab(icons.nth(0)), byLink, "with a key held, as the row's link");
        // WebKit under test opens no tab for a key held; the two still do the same.
        assert.deepEqual(byLink, { asked: name === "WebKit" ? [] : [itsPage], here: "/" });
      }
      await done();
    }
    // Under sm the icons are a button, which opens to the amounts.
    const { page, done } = await open(browser, 390);
    await page.evaluate(() => window.probe.several());
    const icons = page
      .locator("table.dt tbody > tr")
      .nth(1)
      .locator("[data-reveal-tip]:has([data-asset-cluster]):visible");
    const b = await icons.first().boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForSelector("[data-reveal-tip-bubble]");
    assert.deepEqual(await opened(page), []);
    await done();
  });

  test(`${name}: the keyboard's order, what is read out and a selection are as they were`, opts, async () => {
    const said = async (before) => {
      const { page, done } = await open(browser, 390, false);
      await page.evaluate(() => window.probe.controls());
      if (before) await page.addStyleTag({ content: AS_IT_WAS });
      const read = await page.locator("table.dt").ariaSnapshot();
      const stops = [];
      for (let i = 0; i < 8; i++) {
        // Safari's own key for a stop at links.
        await page.keyboard.press(name === "WebKit" ? "Alt+Tab" : "Tab");
        stops.push(await page.evaluate(() => document.activeElement.textContent || document.activeElement.ariaLabel));
      }
      const words = await page.locator("[data-words]").nth(1).boundingBox();
      const drag = [];
      for (const y of [words.y + words.height / 2, words.y + words.height + 1]) {
        await page.evaluate(() => getSelection().removeAllRanges());
        await page.mouse.move(words.x - 1, y);
        await page.mouse.down();
        await page.mouse.move(words.x + words.width + 20, y, { steps: 6 });
        await page.mouse.up();
        drag.push(await page.evaluate(() => getSelection().toString()));
      }
      await page.evaluate(() => getSelection().selectAllChildren(document.querySelectorAll("[data-words]")[1]));
      const chosen = await page.evaluate(() => getSelection().toString());
      await done();
      return { read, stops, drag, chosen };
    };
    const [now, was] = [await said(false), await said(true)];
    assert.deepEqual(now, was);
    assert.equal(now.stops.filter((s) => s === "Name 1").length, 1, `one stop at a card's link: ${now.stops}`);
    assert.equal(now.chosen, "1,234 words");
  });
}
