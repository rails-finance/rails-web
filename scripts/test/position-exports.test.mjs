// The position pages' shared exports (lib/shared/position-exports.ts): every
// digit of a drawn figure, "not read" for what was not read, and a history cut
// short stated in both files.
// Run: npm test
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

let browser, page;
before(async () => {
  browser = await launch();
  if (!browser) return;
  // esbuild leaves a regex's dashes as they are, so the page names its charset.
  const html = shell("").replace("<head>", '<head><meta charset="utf-8">');
  ({ page } = await openPage(browser, { html, js: await bundle("position-exports.dom.tsx") }));
});
after(() => browser?.close());

const run = (name, ...args) => page.evaluate(([n, a]) => window.probe[n](...a), [name, args]);
const check = (name, fn) =>
  test(name, async (t) => {
    if (!browser) return t.skip("no browser");
    await fn();
  });

check("a drawn figure takes its exact form only where it is a rounding of it", async () => {
  const say = (drawn, exact, symbol) => run("exactText", drawn, { exact, symbol });
  assert.equal(await say("17.8K", "17763.3", "BOLD"), "17,763.3 BOLD");
  assert.equal(await say("+1.9K USDC", "1880.082925", "USDC"), "+1,880.082925 USDC");
  assert.equal(await say("<0.000001", "0.000000000000000003", "WETH"), "0.000000000000000003 WETH");
  assert.equal(await say("17.8K", "42", "BOLD"), "17.8K");
  assert.equal(await say("65.1%", "65.07000632416047", null), "65.1%");
});

check("the overview's figures: exact, unread, none, a second line and a block", async () => {
  const figure = (label, value) => `<div data-first-view-figure><div>${label}</div><div>${value}</div></div>`;
  const lines = await run(
    "overview",
    figure("Held", '<span id="a">1.2K</span>') +
      figure("Debt", "—") +
      figure("Rewards", "None") +
      figure("Due", "<span data-first-view-pending></span>") +
      figure(
        "Opened",
        "<div>20 Sep 2026</div><div><span data-block-ref><svg></svg><span>26,016,000</span></span></div>",
      ),
    { a: { exact: "1234.5678", symbol: "USDC" } },
  );
  assert.deepEqual(lines, [
    "- **Held:** 1,234.5678 USDC",
    "- **Debt:** not read",
    "- **Rewards:** None",
    "- **Due:** not read",
    "- **Opened:** 20 Sep 2026, block 26,016,000",
  ]);
});

check("a whole history: numbered, exact, an unread amount named", async () => {
  const { md, csv, note } = await run("files", 2, 0, false);
  assert.equal(note, null);
  assert.match(md, /## Events \(all 2, oldest first\)/);
  assert.match(md, /\| 2 \|.*\+1,234\.56789 USDC; ODD: not read \|/);
  assert.doesNotMatch(md, /Holds/);
  const rows = csv.split("\r\n");
  assert.equal(rows.length, 3);
  assert.match(rows[1], /^1,.*USDC \+1234\.56789; ODD: not read/);
});

check("amounts name the side their signs are counted from", async () => {
  const wallet = await run("files", 2, 0, false);
  assert.match(wallet.md, /\| Amounts \(\+ into the wallet; − out of it\) \|/);
  assert.match(wallet.csv, /^#,.*,Amounts \(\+ into the wallet; - out of it\),Tx Hash/);
  // The first event puts tokens in, the second takes them out, the third does neither.
  const { md, csv } = await run("sides");
  assert.match(md, /\| Amounts \(\+ into the position; − out of it\) \|/);
  assert.match(md, /\| 1 \|[^\n]*\| \+5 WETH; \+2 BPT; 1 WETH of fees \|/);
  assert.match(md, /\| 2 \|[^\n]*\| −5 WETH; −2 BPT; 1 WETH of fees \|/);
  assert.match(md, /\| 3 \|[^\n]*\| 5 WETH; 2 BPT; 1 WETH of fees \|/);
  assert.match(csv, /Amounts \(\+ into the wallet; - out of it\)/);
  for (const row of csv.split("\r\n").slice(1)) assert.match(row, /WETH -5; BPT \+2; WETH 1 of fees/);
  const none = await run("files", 2, 0, false, { historyNotRead: null }, true);
  assert.match(none.md, /\| Amounts \|/);
  assert.match(none.csv, /,Amounts,/);
});

check("a counted cut keeps the whole history's numbers", async () => {
  const { md, csv } = await run("files", 60, 100, false);
  assert.match(md, /## Events \(the newest 50 of 160, oldest first\)/);
  assert.match(
    md,
    /^Holds 60 of 160 events, \d+ \w+ \d{4} to \d+ \w+ \d{4}\. Older events are left out\. The numbers are places in the whole history\.$/m,
  );
  assert.match(md, /The CSV lists all 60 events/);
  assert.match(md, /\n\| 160 \|/);
  assert.match(csv.split("\r\n")[1], /^,,,"Holds 60 of 160 events, .*Older events are left out\./);
  assert.match(csv.split("\r\n")[2], /^101,/);
});

check("a least total, and a cut nothing counts, say what the numbers count from", async () => {
  assert.match(
    (await run("files", 3, 10, true)).md,
    /Holds 3 of at least 13 events, .*\. Older events are left out\. The numbers count from that least total/,
  );
  const older = await run("files", 3, 0, false, { uncounted: "older" });
  assert.match(older.md, /are not places in the whole history/);
  assert.match(older.csv, /Holds 3 events, .*\. Older events may be missing\./);
  assert.match(older.note, /Older events may be missing\./);
  assert.match(
    (await run("files", 3, 0, false, { uncounted: "newer" })).md,
    /Holds 3 events, .*\. Newer events may be missing\./,
  );
});

check("a cut at neither end states the page's own sentence", async () => {
  const { md, csv, note } = await run("files", 2, 0, false, { uncounted: { said: "It ends early." } });
  assert.match(md, /\(2 listed, the whole count not known, oldest first\)\n\nIt ends early\. Holds 2 events, /);
  assert.match(csv, /It ends early\. Holds 2 events, /);
  assert.match(note, /^It ends early\. Holds 2 events, /);
});

check("a history not read is not an empty one", async () => {
  const { md, note } = await run("files", 0, 0, false, { historyNotRead: "The history was not read." });
  assert.match(md, /## Events \(not read\)\n\nThe history was not read\./);
  assert.match(note, /not read/);
  assert.match((await run("files", 0, 0, false)).md, /## Events \(none\)/);
});

check("a table cell not read is told from one with no figure", async () => {
  const lines = await run("thenNow");
  assert.deepEqual(lines.slice(-3), ["| A | not read | 1 |", "| B | no figure | no figure |", "| C |  | not read |"]);
});

check("a token's symbol is no formula, and breaks no cell or row", async () => {
  const { md, csv } = await run("odd");
  const rows = csv.split("\r\n");
  assert.equal(rows.length, 7);
  assert.ok(rows[1].includes(`"'=HYPERLINK(""x"") -5"`), rows[1]);
  for (const [i, lead] of [
    [2, ",'+A -5,"],
    [3, ",'-A -5,"],
    [4, ",'@A -5,"],
    [5, ",' -5,"],
  ])
    assert.ok(rows[i].includes(lead), rows[i]);
  assert.ok(rows[6].includes('"A,""B""\nC|D -5"'), rows[6]);
  assert.match(md, /\| 6 \|.*\| −5 A,"B" C\\\|D \|/);
});
