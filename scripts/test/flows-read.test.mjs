// An event card's wait for the page's flow model ends when the Lifetime flows
// read does (lib/shared/flows-read.ts). Each shared path is drawn while the
// read is out, with its model, and after the read ended without one: the
// family ledgers over LedgerCell, the cToken account cells and their sheet,
// and Compound V3's cells and sheet. The states are drawn in
// scripts/test/flows-read.render.mjs, run through tsx because the components
// import through `@/`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { flowModelStanding, oneAssetNote, unreadBalanceTip } from "../../lib/shared/flows-read.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/flows-read.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const PENDING = /data-ledger-pending/g;
const UNREAD = /data-cell-unread/g;
const count = (html, re) => (html.match(re) ?? []).length;

test("the model is ready with one, waiting while its read is out, absent once the read ends without one", () => {
  for (const read of [undefined, "reading", "failed", "withheld", "done"])
    assert.equal(flowModelStanding({ model: {}, read }), "ready");
  assert.equal(flowModelStanding({ model: null }), "waiting");
  assert.equal(flowModelStanding({ model: null, read: "reading" }), "waiting");
  for (const read of ["failed", "withheld", "done"])
    assert.equal(flowModelStanding({ model: null, read }), "absent", read);
});

test("the tip says why the balance is not known", () => {
  assert.match(unreadBalanceTip("failed"), /^The flow history was not read/);
  assert.match(unreadBalanceTip("withheld"), /^Part of the history is not loaded/);
  assert.match(unreadBalanceTip("done"), /does not state this balance/);
});

test("a failed read that got the history names what it did not get", () => {
  const what = "the decimals of WETH were";
  assert.match(unreadBalanceTip("failed", false, what), /^The decimals of WETH were not read, so/);
  assert.match(oneAssetNote("USDC", true, "failed", false, what).tip, /alone\. The decimals of WETH were not read, so/);
});

test("a reload is offered only where no button reads again", () => {
  assert.match(unreadBalanceTip("failed"), /Reload to try again\.$/);
  assert.doesNotMatch(unreadBalanceTip("failed", true), /Reload/);
  const note = (again) => oneAssetNote("ETH", "debt", "failed", again).tip;
  assert.match(note(false), /Reload to try again\.$/);
  assert.doesNotMatch(note(true), /Reload/);
});

test("each family ledger waits while the read is out and draws the event's figure once it fails", () => {
  const families = Object.keys(got.families);
  assert.equal(families.length, 10);
  for (const f of families) {
    assert.equal(count(got.families[f].reading, PENDING), 1, `${f} reading`);
    for (const read of ["failed", "withheld", "done"]) {
      assert.equal(count(got.families[f][read], PENDING), 0, `${f} ${read}`);
      assert.match(got.families[f][read], /12\.5 COLL/, `${f} ${read}`);
    }
  }
});

test("MakerDAO's and Morpho's cells hold a ledger's place only while the read is out", () => {
  for (const f of ["makerdao", "morpho"]) {
    assert.ok(got.cells[f].reading > 0, f);
    for (const read of ["failed", "withheld", "done"]) assert.equal(got.cells[f][read], 0, `${f} ${read}`);
    // The hook hands its read to the cards.
    assert.deepEqual(got.hooks[f], ["reading", "reading"], f);
  }
});

test("a family ledger opens once the model lands", () => {
  assert.equal(count(got.liquityAnswered, PENDING), 0);
  assert.match(got.liquityAnswered, /data-ledger-toggle="collateral"/);
});

test("the cToken account cells and sheet: waiting, answered, failed", () => {
  const { reading, answered, failed, withheld, missing } = got.ctoken;
  assert.equal(count(reading.html, PENDING), 2);
  assert.equal(reading.sheet, "waiting");
  assert.equal(count(answered.html, PENDING) + count(answered.html, UNREAD), 0);
  assert.match(answered.html, /data-ledger-toggle="collateral"/);
  assert.equal(answered.sheet, "sheet");
  for (const [state, tip] of [
    [failed, /flow history was not read/],
    [withheld, /Part of the history is not loaded/],
    // The history was read, and holds no row for this event.
    [missing, /does not state this balance/],
  ]) {
    assert.equal(count(state.html, PENDING), 0);
    assert.equal(count(state.html, UNREAD), 2);
    assert.match(state.html, />—</);
    assert.match(state.html, tip);
    // The dash is read out as its tip.
    assert.doesNotMatch(state.html, /Not known\./);
    assert.equal(state.sheet, "cells");
  }
});

test("Compound V2: a sheet that owes nothing says so, and says the rest is not shown for past events", () => {
  const unread = "Not shown for past events";
  const rest = { borrowable: unread, "collateral-factor-DAI": unread };
  assert.deepEqual(got.ctoken.figures, [
    { "collateral-can-fall": "No debt", "limit-used": "No debt", ...rest },
    { "collateral-can-fall": unread, "limit-used": unread, ...rest },
  ]);
});

test("Compound V3: a failed read leaves the event's own figures, and — for collateral the event does not state", () => {
  const { reading, answered, failed } = got.compound;
  assert.equal(count(reading.html, PENDING), 2);
  assert.equal(reading.sheet, "waiting");
  assert.equal(count(answered.html, PENDING) + count(answered.html, UNREAD), 0);
  assert.equal(answered.sheet, "sheet");
  assert.equal(count(failed.html, PENDING), 0);
  assert.equal(failed.sheet, "cells");
  assert.equal(count(failed.html, UNREAD), 1);
  assert.match(failed.html, /flow history was not read/);
  assert.match(failed.html, /1,?000/);
  assert.doesNotMatch(failed.html, />None</);
});

test("the note under a figure that is one asset's names what was not read", () => {
  assert.equal(oneAssetNote("wstETH", false, "failed").line, "wstETH only, other collateral not read");
  assert.equal(oneAssetNote("USDC", true, "failed").line, "USDC lent, collateral not read");
  assert.match(
    oneAssetNote("wstETH", false, "withheld").tip,
    /^This is the account's wstETH alone\. Part of the history/,
  );
  assert.match(oneAssetNote("USDC", true, "done").tip, /does not state the account's collateral at this event/);
});

test("Compound V3: after a failed read the Collateral cell says its figure is the moved asset alone", () => {
  const { supplyAnswered, supplyFailed, lenderFailed } = got.compound;
  assert.match(
    supplyFailed.html,
    /wstETH alone\. The flow history was not read, so the account(&#x27;|')s other collateral is not known/,
  );
  assert.equal(count(supplyFailed.html, UNREAD) + count(supplyFailed.html, PENDING), 0);
  // In sight without opening the tip, above the lent base.
  assert.match(supplyFailed.html, />wstETH only, other collateral not read</);
  assert.match(lenderFailed.html, />wstETH only, other collateral not read<[\s\S]*Lent:/);
  assert.doesNotMatch(supplyAnswered.html, /wstETH only/);
});

test("Compound V3: after a failed read a lent base is called lent", () => {
  const { lendFailed } = got.compound;
  assert.match(lendFailed.html, />USDC lent, collateral not read</);
  assert.match(lendFailed.html, /lent USDC alone\. [^"]*so the account(&#x27;|')s collateral is not known/);
  assert.doesNotMatch(lendFailed.html, /USDC only/);
});
