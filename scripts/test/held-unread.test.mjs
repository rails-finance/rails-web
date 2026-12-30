// A deposit whose last stretch was not read (ui-jobs 1351): its totals, lines
// and spoken words give what the events state as the least it can be, with the
// reason. And a side's label inside a sentence, which changes only where the
// second side is held. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { buildFlowModel, labelWord, stateAt } = await import("../../lib/shared/flows-timeline.ts");
const { cameInOf } = await import("../../lib/shared/came-in-words.ts");
const { spDepositFlows } = await import("../../lib/liquity-v2/sp-flow-timelines.ts");
const { depositLifetime, depositNow } = await import("../../lib/liquity-v2/sp-math.ts");
const { STRETCH_WHY } = await import("../../lib/liquity-v2/sp-stretches.ts");
const { DEPOSIT_UNREAD_WHY, depositFlows } = await import("../../lib/polaris/sp-loan-flow-timelines.ts");
const { POLARIS_2026_08 } = await import("../../lib/polaris/deployments.ts");
const { sideSumRows, spokenSide } = await import("../../lib/shared/flows-sum.ts");
const { flowNotes } = await import("../../lib/shared/flow-notes.ts");
const { viewWord } = await import("../../lib/utils/format.ts");

const json = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
const v2 = json("scripts/fixtures/liquity-v2-sp-page/open.json");
const deposit = (over) => {
  const now = depositNow(depositLifetime(v2.timeline.position), v2.chain);
  const o = { open: true, now, nowSec: v2.capturedAt, liquidations: v2.liquidations, ...over };
  return buildFlowModel(spDepositFlows(v2.collateralType, [...v2.timeline.rows].reverse(), o).timeline, null);
};
const linesOf = (m) => {
  const st = stateAt(m, m.liveStop);
  return [...st.collateral.sources, ...st.collateral.bar, ...st.debt.sources, ...st.debt.bar];
};

test("a deposit whose liquidations were not read states each line they move as the least it can be", () => {
  const m = deposit({ now: null, liquidations: null });
  assert.equal(m.sinceUnread.why, STRETCH_WHY.openUnread);
  const least = linesOf(m).filter((x) => x.atLeast);
  assert.ok(least.length > 0);
  for (const x of least) assert.ok(/yield paid in|Paid in|Burned|WETH/.test(x.label), x.label);
  assert.ok(linesOf(m).some((x) => x.label === "Withdrawn" && !x.atLeast));
  const st = stateAt(m, m.liveStop);
  const said = spokenSide(st.collateral, "collateral", "BOLD deposit", "Held", m.unit);
  assert.match(said, /The liquidations since the last event were not read/);
  assert.doesNotMatch(said, /price/);
  assert.match(
    flowNotes(m).segment(least[0], "collateral", "now", true).says,
    /was not read, so it is the least it can be\.$/,
  );
  // A day before the last event is whole.
  assert.ok(![...stateAt(m, 0).collateral.sources, ...stateAt(m, 0).collateral.bar].some((x) => x.atLeast));
});

test("a page behind the chain has every line short; one that read it all, none", () => {
  const behind = deposit({ now: null, behind: true });
  assert.deepEqual([...behind.sinceUnread.keys].sort(), behind.buckets.map((b) => b.key).sort());
  assert.equal(deposit({}).sinceUnread, undefined);
  assert.deepEqual(deposit({ now: null }).sinceUnread.why, STRETCH_WHY.yieldUnread);
});

test("a Polaris deposit the chain gave no answer for has no figure today", () => {
  const { rows } = json("scripts/verify/fixtures/polaris-sp-deposit-35.json");
  const t = (o) => depositFlows(POLARIS_2026_08, "usdp", rows, { now: null, nowSec: 20_774 * 86_400, ...o }).timeline;
  const open = t({ open: true });
  assert.deepEqual(
    open.live.assets.map((a) => [a.side, a.unread, a.unreadWhy]),
    ["collateral", "debt"].map((side) => [side, true, DEPOSIT_UNREAD_WHY]),
  );
  assert.equal(open.sinceUnread.why, DEPOSIT_UNREAD_WHY);
  assert.equal(t({ open: false }).sinceUnread, undefined);
});

test("only a page whose second side is held words its labels anew", () => {
  // Before and after: the health view's names, by viewWord.
  for (const [name, said] of [
    ["Health factor", "health factor"],
    ["LTV", "LTV"],
    ["Loan-to-value", "loan-to-value"],
    ["Collateral ratio", "collateral ratio"],
    // A token's name is lowered here, and kept by labelWord.
    ["wstETH ratio", "wsteth ratio"],
  ])
    assert.equal(viewWord(name), said);
  const plain = { labels: { collateral: "Collateral at the floor", debt: "WETH debt" } };
  assert.equal(labelWord(plain, "collateral"), "collateral at the floor");
  assert.equal(labelWord(plain, "debt"), "weth debt");
  assert.equal(labelWord(plain, "debt", plain.labels.debt), "WETH debt");
  const held = { secondHeld: true, labels: { collateral: "Principal token, PT", debt: "Pending pETH" } };
  assert.equal(labelWord(held, "collateral"), "principal token, PT");
  assert.equal(labelWord(held, "debt"), "pending pETH");
});

test("a total that holds the pool's yield says earned; one with none, deposited", () => {
  assert.equal(cameInOf(deposit({}), "collateral").word, "Deposited and earned");
  const now = { ...depositNow(depositLifetime(v2.timeline.position), v2.chain), pendingYield: 0n };
  const opening = v2.timeline.rows.slice(-1);
  const o = { open: true, now, nowSec: v2.capturedAt };
  assert.equal(
    cameInOf(buildFlowModel(spDepositFlows(v2.collateralType, opening, o).timeline), "collateral").word,
    "Deposited",
  );
  const { rows } = json("scripts/verify/fixtures/polaris-sp-deposit-35.json");
  const t = depositFlows(POLARIS_2026_08, "usdp", rows, { open: false, now: null, nowSec: 20_774 * 86_400 }).timeline;
  assert.equal(cameInOf(buildFlowModel(t), "collateral").word, "Deposited and earned");
});

test("with the yield alone unread, its line and what is held are the least they can be, in the sum as in the words", () => {
  const m = deposit({ now: null });
  const st = stateAt(m, m.liveStop).collateral;
  const { lines, total } = sideSumRows(st, m.unit);
  const by = (label) => lines.find((l) => l.label === label)?.amount;
  assert.match(by("BOLD yield paid in"), /^at least [\d.,]+ BOLD$/);
  assert.match(by("Deposited"), /^[\d.,]+ BOLD$/);
  assert.match(by("Burned by liquidations"), /^[\d.,]+ BOLD$/);
  assert.match(total.amount, /^at least [\d.,]+ BOLD$/);
  assert.match(
    spokenSide(st, "collateral", "BOLD deposit", "Held", m.unit),
    /^BOLD deposit: at least .* held, of at least /,
  );
  assert.match(flowNotes(m).segment(st.bar[0], "collateral", "now", true).says, /the least it can be\.$/);
  // The WETH the liquidations paid was read.
  assert.ok(!stateAt(m, m.liveStop).debt.bar.some((x) => x.atLeast));
  // Read whole, nothing is hedged.
  const read = deposit({});
  const whole = sideSumRows(stateAt(read, read.liveStop).collateral, read.unit);
  assert.ok([...whole.lines, whole.total].every((l) => !/least|not read/.test(l.amount)));
});

test("the totals add what came since the last event, or say what was not read", () => {
  const out = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "--no-warnings", "scripts/test/held-unread.render.mjs"], {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      encoding: "utf8",
    }),
  );
  assert.match(out.read, /^Deposited and earned 26K BOLD, paid 1\.71 WETH, 4 transactions$/);
  assert.match(
    out.unread,
    /^Deposited and earned at least 25K BOLD, paid at least 1\.13 WETH, 4 transactions\. The liquidations since the last event were not read\.$/,
  );
  assert.match(
    out.yield,
    /^Deposited and earned at least 25K BOLD, paid 1\.71 WETH, .*\. The yield since the last event was not read\.$/,
  );
  assert.match(out.none, /^Deposited at least 20K BOLD, paid in not read, 1 transaction\. /);
  // On Liquity V1 only what liquidations used is not known, so what came in is
  // whole and is turned over; behind a newer event, neither can be stated.
  assert.equal(out.v1.unread.atLeast, null);
  assert.ok(out.v1.unread.turnover >= 2);
  assert.equal(out.v1.behind.atLeast.deposited, true);
  assert.equal(out.v1.behind.turnover, null);
});
