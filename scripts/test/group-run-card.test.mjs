// A run card's closed row on a timeline (components/shared/timeline-run-card.tsx):
// a run with summed legs leads T1 with the spine's word (event-card.tsx
// `groupPill`) and its header states none; a custody run, a run with nothing
// summed and a served shape's name keep the header's word. Every shape draws
// its pill and the range's ends in the number column (`GroupEndNumber`), the
// lowest left out where it is the highest. A day's mark (flow-day-mark.tsx)
// is a hook and draws nothing.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/group-run-card.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ),
  ));
const t1Words = (html) => [...html.matchAll(/data-t1-word=""[^>]*>([^<]*)</g)].map((m) => m[1]);
const headWords = (html) => [...html.matchAll(/data-group-word=""[^>]*>(?:<[^>]*>)*([^<]*)</g)].map((m) => m[1]);
const ends = (html) => [...html.matchAll(/data-group-num="(\w+)"[^>]*>(\d+)</g)].map((m) => [m[1], m[2]]);
const closedPills = (html) => [...html.matchAll(/data-group-pill="closed"/g)].length;

test("a summed redemption run leads T1 with the spine's word and states none in its header", () => {
  const html = RAW().runs.redemptions;
  assert.deepEqual(t1Words(html), ["Redemptions"]);
  assert.deepEqual(headWords(html), []);
  assert.equal(closedPills(html), 1);
});

test("a family that names its tokens has them named on a group's row", () => {
  const words = RAW()
    .runs.namesTokens.replace(/<title>.*?<\/title>/g, "")
    .replace(/<[^>]*>/g, " ");
  assert.match(words, /25(\.0)?K\s+USDC/);
});

test("a custody run, a run with nothing summed and a served shape keep the header's word", () => {
  const { custody, nothingSummed, served } = RAW().runs;
  for (const [html, word] of [
    [custody, "Transfers"],
    [nothingSummed, "Rate changes"],
    [served, "Served shape"],
  ]) {
    assert.deepEqual(t1Words(html), []);
    assert.deepEqual(headWords(html), [word]);
    assert.equal(closedPills(html), 1);
  }
});

test("a run of transfers that holds a liquidation's fee counts it apart in its name", () => {
  const { custody, custodyWithFee } = RAW().runs;
  assert.match(custodyWithFee, /aria-label="5 transfers and 1 liquidation fee[,"]/);
  assert.doesNotMatch(custodyWithFee, /6 transfers/);
  assert.doesNotMatch(custody, /liquidation fee/);
});

test("one row of rate changes draws the setting's mark and can be chosen", () => {
  const html = RAW().runs.wholeNothingSummed;
  assert.deepEqual(headWords(html), []);
  assert.match(html, /aria-label="Rate changes"/);
  assert.match(html, /evt-row-target/);
  assert.equal(closedPills(html), 0);
});

test("the closed row's number column states the range's ends, the lowest left out where it is the highest", () => {
  const { redemptions, sameEnds } = RAW().runs;
  assert.deepEqual(ends(redemptions), [
    ["hi", "99"],
    ["lo", "97"],
  ]);
  assert.deepEqual(ends(sameEnds), [["hi", "5"]]);
});

test("a day's mark is a hook that draws nothing", () => {
  assert.equal(RAW().dayMark, '<span data-flow-day-mark="20428" data-flow-day-flash=""></span>');
});

/** The stamp column: what it is on, and its markup. */
const stampOf = (html) => {
  const m = /data-spine-col="(\w+)">(.*?)<\/div>/.exec(html);
  return { col: m?.[1], html: m?.[2] ?? "", text: (m?.[2] ?? "").replace(/<[^>]*>/g, "") };
};

test("a row states its date until the reader chooses, its number kept on the stamp", () => {
  const s = stampOf(RAW().stamps.byDefault);
  assert.equal(s.col, "date");
  assert.match(s.html, /data-spine-wide-stamp="" data-event-number="7"/);
  assert.match(s.text, /^6 Dec '25|^6 Dec &#x27;25/);
});

test("a row with no transaction keeps its number under Transaction hash", () => {
  const s = stampOf(RAW().stamps.noHash);
  assert.deepEqual([s.col, s.text], ["number", "7"]);
});

test("a row with a number slot keeps its first number on a wide stamp", () => {
  assert.match(stampOf(RAW().stamps.slotted).html, /data-spine-wide-stamp="" data-event-number="7"/);
});

test("under Transaction hash a served folder counts its events and a client run its transactions", () => {
  const { servedTx, servedOne, clientTx } = RAW().stamps;
  const at = (html) => [stampOf(html).col, stampOf(html).text.replace(/\s+/g, " ")];
  assert.deepEqual(at(servedTx), ["tx", "1,234 events"]);
  assert.deepEqual(at(servedOne), ["tx", "1 event"]);
  assert.deepEqual(at(clientTx), ["tx", "2 transactions"]);
  assert.deepEqual(ends(servedTx), []);
});

test("the retired switches become the stamp they chose", () => {
  assert.deepEqual(
    RAW().migrated.map((d) => d.rowStamp),
    ["date", "tx", "date", "date", "number", "date"],
  );
  for (const d of RAW().migrated)
    assert.ok(
      !("showTxHashes" in d) && !("showEventTimes" in d) && !("showTxHash" in d),
      "a retired switch leaves the stored preferences",
    );
});

test("an explanation of one sentence is drawn", () => {
  assert.match(RAW().oneSentence, /data-explanation-body(?:(?!<\/section).)*The market was resumed\./s);
});
