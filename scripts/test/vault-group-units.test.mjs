// A vault holder's group of like events states one sum three ways: in its
// header, in its opened card and in its members' rows. Made-up deposits,
// withdrawals and share transfers, in a 6-decimal asset and an 18-decimal one.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const render = (cases) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/vault-group-units.render.mjs",
        JSON.stringify(cases),
      ],
      { cwd: REPO, encoding: "utf8" },
    ),
  );

const E18 = "0".repeat(18);
const usdc = {
  asset: "USDC",
  share: "vUSDC",
  assetDecimals: 6,
  shareDecimals: 18,
  rows: [
    { assets: "5000000", shares: `5${E18}` },
    { assets: "7250000", shares: `7${E18}` },
    { assets: "1000000", shares: `1${E18}` },
    { assets: "2000000", shares: `2${E18}` },
    { assets: "4000000", shares: `4${E18}` },
  ],
};
// The share token has the 6 decimals here.
const weth = {
  asset: "WETH",
  share: "vWETH",
  assetDecimals: 18,
  shareDecimals: 6,
  rows: [1, 2, 3, 4, 5].map((n) => ({ assets: `${n}5${"0".repeat(17)}`, shares: `${n}000000` })),
};
const CASES = [
  { ...usdc, kind: "deposit" },
  { ...usdc, kind: "withdrawal" },
  { ...weth, kind: "deposit" },
  { ...weth, kind: "withdrawal" },
  { ...usdc, kind: "transfer-in" },
  { ...weth, kind: "transfer-out" },
  { ...usdc, kind: "deposit", withheld: "The decimals disagree." },
];
const out = render(CASES);
const num = (text) => Number(text.replace("−", "-").replace(/[+,]/g, ""));
const of = (figures, symbol) => figures.find((f) => f.symbol === symbol);

const EXPECTED = [
  { USDC: "19.25", vUSDC: "19" },
  { USDC: "−19.25", vUSDC: "−19" },
  { WETH: "17.50", vWETH: "15" },
  { WETH: "−17.50", vWETH: "−15" },
  { vUSDC: "19" },
  { vWETH: "−15" },
];
for (const [i, want] of EXPECTED.entries()) {
  const { kind, asset } = CASES[i];
  test(`${asset} ${kind}s: the header, the opened card and the rows agree`, () => {
    const { header, group, members } = out[i];
    for (const [symbol, text] of Object.entries(want)) {
      assert.equal(of(group, symbol).text, text, `the card's ${symbol}`);
      assert.equal(of(header, symbol).value, Math.abs(num(text)), `the header's ${symbol}`);
      const rows = members.reduce((sum, m) => sum + num(of(m, symbol).text), 0);
      assert.equal(rows, num(text), `the rows' ${symbol}`);
    }
  });
}

test("a row's exact figure is in whole tokens", () => {
  assert.equal(of(out[0].members[1], "USDC").value, "7.25");
  assert.equal(of(out[2].members[0], "WETH").value, "1.5");
  assert.equal(of(out[2].members[0], "vWETH").value, "1");
});

test("an asset whose decimals disagree is summed in no card, and its receipt keeps the raw integer", () => {
  assert.equal(out[6].group, null);
  assert.equal(of(out[6].members[0], "USDC").text, "—");
  assert.equal(of(out[6].members[0], "USDC").value, "5000000");
});
