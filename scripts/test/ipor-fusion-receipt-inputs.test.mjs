// The IPOR Fusion receipts list what a worked figure is worked from
// (lib/ipor-fusion/vault-provenance.ts), and the figure comes back from the
// rows listed. The sample's vaults are in scripts/fixtures/ipor-fusion-vaults/.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const P = await import("../../lib/ipor-fusion/vault-provenance.ts");
const { vaultRosterShownProv, PRESET_NOTE } = await import("../../lib/vaults/roster-provenance.ts");
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");

const C = { chainId: 1, blockNumber: 26_445_316, vault: "0xabc", vaultName: "Sample", assetSymbol: "USDC" };
const num = (info, label) => Number(info.inputs.find((x) => x.label.startsWith(label)).value.replace(/,/g, ""));
const whole = (info) => assert.deepEqual(untracedInputs(info.formula, info.inputs), []);

test("a row's share lists its amount and the rows' sum", () => {
  const f = {
    venue: "market 1 (Aave V3)",
    amount: "2,500,000",
    book: "4,510,812.757645",
    added: "the asset in the vault and 4 markets",
  };
  const info = P.iporShareProv(C, { ...f, total: "less-fee" });
  whole(info);
  assert.equal(((num(info, "this row") / num(info, "the rows' sum")) * 100).toPrecision(4), "55.42");
  assert.match(info.summary, /less the management fee not yet taken/);
  assert.match(
    P.iporShareProv(C, { ...f, total: "less-fee-differs" }).summary,
    /not yet taken and the amount not in a row/,
  );
  assert.match(P.iporShareProv(C, { ...f, total: "differs" }).summary, /differs from the rows/);
  assert.match(P.iporShareProv(C, { ...f, total: "unread" }).summary, /did not answer/);
  const empty = P.iporShareProv(C, { ...f, amount: "0", book: "0", total: "equal" });
  assert.equal(empty.formula, undefined, "0 ÷ 0 is no formula");
  assert.match(empty.rule, /where the rows' sum is 0/);
});

test("the management fee row states the vault's answer, or the shortfall where that is smaller", () => {
  const read = P.iporFeeNotTakenProv(C, {
    fee: "1,204.51",
    answered: "1,204.512345",
    short: "1,204.512345",
    capped: false,
  });
  assert.equal(read.formula, undefined);
  assert.equal(read.kind, "chain");
  const capped = P.iporFeeNotTakenProv(C, { fee: "10.00", answered: "12", short: "10", capped: true });
  whole(capped);
  assert.equal(Math.min(num(capped, "fee answered"), num(capped, "shortfall")), 10);
  assert.match(capped.summary, /this row states the shortfall/);
});

test("an amount in no row comes back from its rows", () => {
  const f = {
    total: "5.125",
    summed: "5.115",
    added: "the asset in the vault and 1 market",
    feeUnread: false,
    over: true,
  };
  const over = P.iporMarketsGapProv(C, { ...f, fee: null });
  whole(over);
  assert.ok(Math.abs(num(over, "total assets") - num(over, "the rows' sum") - 0.01) < 1e-9);
  assert.match(over.summary, /beyond the rows/);
  const fee = P.iporMarketsGapProv(C, { ...f, fee: "0.002", over: false });
  whole(fee);
  assert.match(fee.summary, /short of the rows above, less/);
  assert.match(P.iporMarketsGapProv(C, { ...f, fee: null, feeUnread: true }).summary, /may hold one/);
});

test("the vaults counts come back from their rows", () => {
  const e = P.iporEmptyCountProv(C, 58, { listed: 181, funded: 120, unread: 3 });
  whole(e);
  assert.equal(num(e, "vaults listed") - num(e, "vaults holding") - num(e, "vaults that did not"), 58);
  assert.doesNotMatch(P.iporEmptyCountProv(C, 61, { listed: 181, funded: 120, unread: 0 }).formula, /did not answer/);
  const s = vaultRosterShownProv(12, 40, ["Asset: USDC"]);
  assert.equal(num(s, "vaults holding") - num(s, "left out"), 12);
  assert.doesNotMatch(s.summary, /registry/, "the preset's words stay with the preset");
  const under = (preset) => vaultRosterShownProv(12, 40, [`${preset} ${PRESET_NOTE}`]).summary;
  assert.match(under("Endorsed"), /registry/);
  assert.doesNotMatch(under("Endorsed"), /census/);
  assert.match(under("10+ holders"), /census/);
  assert.doesNotMatch(under("10+ holders"), /registry/);
  assert.match(under("10+ holders or Yearn endorsed"), /census block\. Endorsement is/);
});

test("no receipt names a server variable", () => {
  const r = { roleId: "1", account: "0xdef", accessManager: "0xacc", fromBlock: 1, toBlock: 2 };
  for (const info of [P.iporRoleProv(C, r), P.iporRoleNoneProv(C, r)])
    assert.doesNotMatch(JSON.stringify(info), /[A-Z]+_RPC_URL/);
});
