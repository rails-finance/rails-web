// A listing row or a position card that holds native ETH draws the ETH mark, and one that holds
// WETH the wrapped mark (components/shared/token-chip-icon.tsx).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/listing-native-eth.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

for (const [family, mark] of [
  ["liquityV1", "eth"],
  ["compoundV2", "eth"],
  ["fluid", "eth"],
  ["fluidWeth", "weth"],
  ["compoundV2Card", "eth"],
  ["fluidCard", "eth"],
  ["fluidWethCard", "weth"],
])
  test(`${family}: open and ended draw ${mark}.png`, () => {
    assert.deepEqual(got[family], { open: [mark], closed: [mark] });
  });

for (const [what, mark] of [
  ["zeroAddress", "eth"],
  ["wrapped", "weth"],
  ["v1Deposit", "eth"],
  ["v1Stake", "eth"],
  ["cEth", "eth"],
  ["cEthCards", "eth"],
  ["cEthPill", "eth"],
  ["titleCompoundV2", "eth"],
  ["titleFluid", "eth"],
  ["titleFluidWeth", "weth"],
  ["titleV1", "eth"],
  ["titleCow", "eth"],
  ["titleCowWeth", "weth"],
  ["titlePendle", "eth"],
  ["titleAaveV3", "eth"],
  ["swapPrice", "eth"],
  ["swapPriceWeth", "weth"],
  ["startEth", "eth"],
  ["startWeth", "weth"],
  ["unitEth", "eth"],
  ["unitWeth", "weth"],
  ["walletDeposit", "eth"],
  ["walletStake", "eth"],
  ["cEthMarket", "eth"],
  ["v1Claim", "eth"],
  ["fluidEventCards", "eth"],
  ["fluidWethEventCards", "weth"],
  ["fluidSheetBook", "eth"],
  ["fluidFlowBook", "eth"],
])
  test(`${what}: an event's figures draw ${mark}.png`, () => {
    assert.deepEqual(got[what], [mark]);
  });

for (const [what, mark] of [
  ["groupServed", "eth"],
  ["groupServedCTokens", "eth"],
  ["groupServedRepaid", "eth"],
  ["groupServedWeth", "weth"],
  ["groupUnsaid", "weth"],
  ["groupRepaid", "eth"],
  ["groupSeized", "eth"],
  ["groupFluid", "eth"],
  ["groupV1", "eth"],
])
  test(`${what}: a group's sums draw ${mark}.png`, () => {
    assert.deepEqual(got[what], [mark]);
  });
