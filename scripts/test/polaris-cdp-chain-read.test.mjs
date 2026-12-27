// lib/polaris/cdp-chain-read.ts: a call that fails inside a CDP's multicall is
// "not read" and never a zero (ui-jobs 936).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import "../verify/lib/server-only-hook.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    if (url.endsWith(".tsx")) {
      const src = readFileSync(fileURLToPath(url), "utf8");
      const names = [...src.matchAll(/^export (?:async )?(?:function|const) (\\w+)/gm)].map((m) => m[1]);
      const body = names.map((n) => "export const " + n + " = () => null;").join("\\n");
      return { url: "data:text/javascript," + encodeURIComponent(body), shortCircuit: true };
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));

const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
const { polarisCdpRead } = await import(ROOT + "lib/polaris/cdp-chain-read.ts");
const { polarisPositionCalls } = await import(ROOT + "lib/sources/chain/polaris-calls.ts");
const { depositHeadFigures, loanHeadFigures } = await import(ROOT + "lib/polaris/sp-loan-chain-read.ts");

const E18 = BigInt(10) ** BigInt(18);
const HEAD = { number: BigInt(100), timestamp: BigInt(1000) };
const FAILED = { status: "failure" };
const answer = (result) => ({ status: "success", result });

/** Every call answered, each uint 1.5; then the ones `fails` names failed. */
function read(market, { isOpen = true, fails = () => false } = {}) {
  const calls = polarisPositionCalls(POLARIS_2026_08, market, BigInt(7));
  const res = calls.contracts.map((c, i) => {
    if (fails(c, i, calls)) return FAILED;
    if (c.functionName === "getCDP")
      return answer({ coll: E18, debt: E18, gasCompDeposit: E18, lastTouchTime: BigInt(9), isOpen });
    if (c.functionName === "isDefensiveMode") return answer(false);
    if (c.functionName === "ownerOf") return answer("0xAB");
    if (c.functionName === "askOracle") return answer(true);
    if (c.functionName === "oracles") return answer([BigInt(0), "0x0", 8, true]);
    return answer((E18 * BigInt(3)) / BigInt(2));
  });
  return polarisCdpRead(market, "7", HEAD, res, calls);
}
const failing = (name) => ({ fails: (c) => c.functionName === name });

test("a whole read states every figure", () => {
  for (const market of ["usdp", "goldp"]) {
    const r = read(market);
    for (const [k, v] of Object.entries({ ...r, ...r.price }))
      if (!(market === "usdp" && k.startsWith("xau"))) assert.notEqual(v, null, `${market} ${k}`);
  }
});

test("an open CDP with one of its own figures failed is stale; a closed one needs its record alone", () => {
  const own = [
    "getCDPEntireDebt",
    "getCDPEntireColl",
    "getCDPAccruedInterest",
    "getCDPAccruedStables",
    "getCDPBcTokenGain",
    "getCDPMintRedeemCollChange",
    "getCDPMintRedeemDebtChange",
  ];
  for (const name of own) {
    assert.equal(read("usdp", failing(name)), null, name);
    assert.equal(read("usdp", { isOpen: false, ...failing(name) }).isOpen, false, name);
  }
  for (const isOpen of [true, false]) assert.equal(read("usdp", { isOpen, ...failing("getCDP") }), null);
});

test("each market figure is null alone where its call failed", () => {
  const whole = read("usdp");
  for (const [name, key] of [
    ["getInterestRate", "interestRate"],
    ["primaryRate", "primaryRate"],
    ["secondaryRate", "secondaryRate"],
    ["isDefensiveMode", "defensiveMode"],
    ["getReserveToDebtRatio", "reserveToDebtRatio"],
    ["MCR", "mcr"],
    ["DEFENSIVE_MODE_MCR", "defensiveMcr"],
    ["ownerOf", "owner"],
  ])
    assert.deepEqual(read("usdp", failing(name)), { ...whole, [key]: null }, name);
  assert.deepEqual(read("usdp", failing("getICR")), { ...whole, icr: null, icrRaw: null });
});

test("a price is null alone, and so is a product of a failed one", () => {
  const at = (n) => ({ fails: (_c, i, calls) => i === calls.price + n });
  const whole = read("goldp").price;
  assert.deepEqual(read("goldp", at(2)).price, { ...whole, curve: null, curveRaw: null, pethUsd: null });
  assert.deepEqual(read("goldp", at(3)).price, { ...whole, ethUsd: null, ethUsdRaw: null, pethUsd: null });
  assert.deepEqual(read("goldp", at(4)).price, { ...whole, xauUsd: null });
  assert.deepEqual(read("goldp", at(0)).price, { ...whole, pethInDebt: null, pethInDebtRaw: null });
});

test("a deposit's and a loan's read is stale when a stated figure failed", () => {
  const n = answer(E18);
  const deposit = [n, n, answer([E18, E18]), n, n, n, answer("0xAB"), n, n];
  const loan = [answer([E18, E18]), n, n, answer("0xAB"), n];
  const without = (res, i) => res.map((r, j) => (j === i ? FAILED : r));
  assert.notEqual(depositHeadFigures(deposit), null);
  for (const i of [0, 1, 2, 3, 4, 5, 7]) assert.equal(depositHeadFigures(without(deposit, i)), null, `deposit ${i}`);
  assert.equal(depositHeadFigures(without(deposit, 8)).pethInStableRaw, null);
  assert.notEqual(loanHeadFigures(loan), null);
  for (const i of [0, 1, 2, 4]) assert.equal(loanHeadFigures(without(loan, i)), null, `loan ${i}`);
  assert.equal(loanHeadFigures(without(loan, 3)).owner, null);
});
