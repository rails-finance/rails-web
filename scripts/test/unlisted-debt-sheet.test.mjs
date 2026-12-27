// A past event does not say the account owed nothing where the live read finds
// a debt the events do not show (components/shared/unlisted-debt-context.tsx).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/unlisted-debt-sheet.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const whyIn = (symbol, noun = "account") =>
  `The latest read finds debt in ${symbol} that the ${noun}'s events do not show, and they do not say where it came from or when it began. So the whole debt here is not known.`;
const dashes = (html) => (html.match(/>—</g) ?? []).length;

test("Compound V2: with a debt the events miss, every figure against debt reads —", () => {
  assert.equal(got.repaid.split("No debt").length - 1, 2, "how far collateral can fall, and the limit used");
  for (const [was, now] of [
    [got.repaid, got.repaidUnlisted],
    [got.owing, got.owingUnlisted],
  ]) {
    assert.ok(!now.includes("No debt"));
    // How far collateral can fall, the limit used, the account's liquidity and the debt side's total.
    assert.equal(dashes(now) - dashes(was), 4);
  }
});

const unseen = (sheet, keys, why) => {
  assert.deepEqual([sheet.debt, sheet.amount, sheet.tip], [{ none: "—" }, null, why]);
  for (const k of keys) assert.deepEqual(sheet[k], { none: "—", why, change: null }, k);
};

test("Aave V3: the debt, health and limits read — where the events miss a debt", () => {
  const { repaid, unlisted, chain, chainListed, owing, owingUnlisted, owingOrdered, noAccount } = got.aave;
  const keys = ["health-factor", "collateral-can-fall", "ltv", "borrowable"];
  assert.deepEqual([repaid.debt.text, repaid["collateral-can-fall"].none, repaid.ltv.text], ["$0", "No debt", "0.00%"]);
  unseen(unlisted, keys, whyIn("DAI"));
  assert.deepEqual(unlisted.owed, []);
  assert.deepEqual(chain, chainListed, "a read of the chain at the block, as SparkLend's are, has every debt");
  assert.equal(chain["collateral-can-fall"].none, "No debt");
  // The debt the events do show keeps its row and its amount.
  assert.equal(owing["health-factor"].text, "2.49");
  for (const sheet of [owingUnlisted, owingOrdered]) {
    unseen(sheet, keys, whyIn("DAI"));
    assert.deepEqual([sheet.rows, sheet.owed], [owing.rows, [["USDC", owing.amount]]]);
  }
  unseen(noAccount, ["health-factor", "ltv"], whyIn("DAI"));
});

test("Morpho: the debt, its LTV and the room to borrow read — where the events miss the debt", () => {
  const { repaid, unlisted, loading, owing, owingUnlisted, loan } = got.morpho;
  const keys = ["ltv", "collateral-can-fall", "borrowable"];
  assert.deepEqual([repaid.ltv.none, repaid["collateral-can-fall"].none], ["No debt", "No debt"]);
  for (const sheet of [unlisted, loading]) {
    assert.match(sheet.tip, /the position's events do not show/);
    unseen(sheet, keys, sheet.tip);
  }
  assert.deepEqual(unlisted.rate, repaid.rate, "the market's rate stands");
  unseen(owingUnlisted, keys, whyIn(loan, "position"));
  assert.deepEqual([owingUnlisted.rows, owingUnlisted.owed], [owing.rows, [[loan, "—"]]]);
  assert.equal(owingUnlisted.before, "—", "nor is the whole debt before it known");
});

test("Compound V3: a row that states the base balance keeps its figures", () => {
  const { stated, replayed } = got.v3;
  assert.deepEqual(stated[1], stated[0]);
  unseen(replayed[1], ["collateral-can-fall", "limit-used"], replayed[1].tip);
  assert.deepEqual(
    replayed[1].owed.map((x) => x[1]),
    ["—"],
    "the base is the asset with the missing debt",
  );
});

test("a group's balances in the asset the events miss read —, and another asset's stay", () => {
  const { listed, unlisted, aave, market } = got.group;
  assert.deepEqual(listed.after, { DAI: "0", USDC: "0", GHO: "10" });
  assert.deepEqual([unlisted.total, unlisted.after], ["—", { DAI: "—", USDC: "0", GHO: "10" }]);
  assert.deepEqual(unlisted.before, { ...listed.before, DAI: "—" });
  assert.deepEqual(unlisted.legs, listed.legs, "what each event moved is known");
  // What the events moved stands; interest in the missing asset does not.
  assert.deepEqual(unlisted.rows, { ...listed.rows, "interest-DAI": "—" });
  assert.notEqual(listed.rows["interest-DAI"], undefined);
  assert.notEqual(listed.rows["interest-GHO"], undefined);
  assert.deepEqual([aave.total, aave.first, aave.after], ["—", "—", { DAI: "—" }], "an Aave V3 group");
  assert.deepEqual(aave.legs, ["−43", "−7"]);
  assert.deepEqual(
    [market.text, market.info.summary],
    ["—", `Market move across these events. No total: ${whyIn("DAI")}`],
  );
  // The missing asset at 0 and at 3; another asset; one read at the block; a supply.
  assert.deepEqual(got.ends, [null, "0", null, "0", "0"]);
});

test("Aave V3: a row's own sheet states no debt summed from the events that miss one", () => {
  assert.deepEqual(got.group.row, [
    { total: "Dollar total not read for this row", moved: ["−43"], owed: ["7"] },
    { total: "—", moved: ["−43"], owed: ["—"] },
  ]);
});

test("Aave V3: a row's own sheet says its risk and limits were not read; a fee's row has neither", () => {
  assert.deepEqual(got.group.rowPanels, [
    ["risk", "health-factor", "Not read for this row"],
    ["limits", "ltv", "Not read for this row"],
  ]);
  assert.deepEqual(got.group.feePanels, []);
});

test("a group's Overview lists the debts after it, and none of its events' moves", () => {
  const [listed, unlisted] = got.group.overview;
  assert.match(listed, /10/);
  assert.match(unlisted, /10.*—/);
  assert.doesNotMatch(unlisted, /−|more under/);
  assert.equal(unlisted.match(/—/g).length, 1, "the total's");
});

test("Morpho: a position that lends and borrows reads — in its cells", () => {
  const [was, now] = got.cells;
  assert.deepEqual([was.sheet, now.sheet], [true, true], "no sheet");
  assert.deepEqual(was.cells, { debt: "10", health: "loading", ltv: "loading", rate: "loading" });
  assert.deepEqual(now.cells, { debt: "—", health: "—", ltv: "—", rate: "loading" });
});

test("the Explanation says nothing of the whole debt, and gives the reason once", () => {
  const { says } = got;
  const why = whyIn("DAI");
  const now = (k) => says[k][1];
  const was = (k) => says[k][0];
  assert.equal(was("aaveCleared")[1], "With no debt left, the account cannot be liquidated.");
  assert.deepEqual(now("aaveCleared"), [was("aaveCleared")[0], why]);
  // A fall to liquidation and a health factor's move: one reason for both.
  assert.equal(was("aaveNear").length, 3);
  assert.deepEqual(now("aaveNear"), [was("aaveNear")[0], why]);
  // The Pool liquidates only below 1; the figure is what is not known.
  assert.deepEqual(now("aaveLiquidation").slice(1), ["The health factor had fallen below 1.", why]);
  // The debt it is said to clear is the one the live read finds.
  assert.deepEqual(now("aaveSameAsset"), ["Repaid 100 USDC of the account's debt.", whyIn("USDC")]);
  assert.deepEqual(was("sparkCleared").slice(1), [
    "The account's USDC debt is cleared in full.",
    "With no debt left, the account has no health factor and cannot be liquidated.",
  ]);
  // The USDC the events state is repaid; the account still owes the other debt.
  assert.deepEqual(now("sparkCleared"), [...was("sparkCleared").slice(0, 2), why]);
  assert.deepEqual(now("sparkSameAsset"), ["Repaid 100 USDC of the account's debt.", whyIn("USDC")]);
  assert.equal(
    was("sparkSafer")[1],
    "Collateral value could now fall 50% against the debt before liquidation, up from 20%.",
  );
  assert.deepEqual(now("sparkSafer"), [was("sparkSafer")[0], why]);
  assert.equal(was("sparkClosed")[1], "This closed the position: the account holds nothing and owes nothing.");
  assert.deepEqual(now("sparkClosed"), [was("sparkClosed")[0], why]);
  assert.match(was("sparkLiquidation").join(" "), /health factor was 0\.98.*back to 1\.30/);
  assert.deepEqual(now("sparkLiquidation").slice(1), [
    "The account's health factor had fallen below 1, so anyone could liquidate it.",
    why,
  ]);
  const loan = whyIn("USDC", "position");
  assert.deepEqual(now("morphoRepaid"), ["Repaid 10 USDC of the position's debt.", loan]);
  assert.deepEqual(now("morphoClosed"), ["Withdrew 1 WETH of collateral from the position.", loan]);
  assert.deepEqual(now("morphoFirst"), ["Borrowed 10 USDC against the position's WETH collateral.", loan]);
  assert.equal(was("v2First").length, 2);
  assert.notEqual(was("v2First")[1], whyIn("USDC"));
  assert.deepEqual(now("v2First"), [was("v2First")[0], whyIn("USDC")]);
  // An event that said nothing of the whole debt reads as it did, and so does
  // one whose log states the debt.
  for (const k of ["aaveSafe", "morphoSupply", "v2Other", "v2Cleared", "sparkUnread"])
    assert.deepEqual(now(k), was(k), k);
});

test("a group's Explanation gives the reason in place of what the debt went from and to", () => {
  assert.deepEqual(got.groupSays, [["The debt went from 2,000 to 1,000 USDC."], [whyIn("DAI")]]);
});

test("Compound V2: a balance the event's log states is kept, and a carried one reads —", () => {
  let kept = 0;
  let carried = 0;
  let cleared = 0;
  let accrued = 0;
  for (const [name, [was, now]] of Object.entries(got.v2))
    was.forEach((w, n) => {
      const e = now[n];
      if (!w.rows) return;
      const at = `${name} ${n} ${w.type} ${w.market}`;
      assert.equal(e.total, "—", at);
      // The rows that add up to the total, and each asset's interest.
      for (const [k, text] of Object.entries(e.carry)) assert.equal(text, "—", `${at}: ${k}`);
      assert.deepEqual(Object.keys(e.carry), Object.keys(w.carry), at);
      assert.deepEqual(e.interest, "DAI" in w.interest ? { ...w.interest, DAI: "—" } : w.interest, at);
      accrued += Object.keys(w.interest).length;
      const states = w.market === "DAI" && ["borrow", "repay", "liquidation"].includes(w.type);
      const { DAI: before, ...others } = w.rows;
      const { DAI: after, ...othersNow } = e.rows;
      assert.deepEqual(othersNow, others, `${at}: another asset's stay`);
      assert.equal(after, before == null || states ? before : "—", at);
      if (before != null) states ? kept++ : carried++;
      // Repaid in full: listed as owed none of only where the log says so.
      assert.equal(e.repaid.includes("DAI"), states && w.repaid.includes("DAI"), at);
      if (e.repaid.includes("DAI")) cleared++;
    });
  assert.ok(
    accrued > 0 && kept > 0 && carried > 0 && cleared > 0,
    `${kept} kept, ${carried} carried, ${cleared} cleared`,
  );
  assert.deepEqual(got.v2EndsNow, [["5", "0"]], "a group's ends are its first and last rows' own");
});

test("a group's interest and market move read — where its members' miss a debt", () => {
  assert.deepEqual(got.carried, [
    { "group-interest": "$6.00", "group-market": "$6.00" },
    { "group-interest": "—", "group-market": "—" },
  ]);
});
