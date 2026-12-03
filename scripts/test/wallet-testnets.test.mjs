// "Include testnets" (rails-ops ui-jobs 952): which chains, positions and Protocol pills stand
// while the switch is off, and the line that says what it hid.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { CHAINS, MAINNET_CHAIN_ID, SEPOLIA_CHAIN_ID, chainShownUnder } from "../../lib/shared/chains.ts";
import { heldUnder, hiddenTestnetLine, testnetsStand } from "../../lib/wallet/wallet-testnets.ts";

const onTestnet = (p) => CHAINS[p.chain]?.testnet === true;
const eth = (family) => ({ family, chain: MAINNET_CHAIN_ID });
const sep = (family) => ({ family, chain: SEPOLIA_CHAIN_ID });

test("a chain shows under the switch: a mainnet always, a testnet while it is on", () => {
  assert.equal(chainShownUnder(true, MAINNET_CHAIN_ID), true);
  assert.equal(chainShownUnder(false, MAINNET_CHAIN_ID), true);
  assert.equal(chainShownUnder(true, SEPOLIA_CHAIN_ID), true);
  assert.equal(chainShownUnder(false, SEPOLIA_CHAIN_ID), false);
});

test("testnet rows stand with the switch on, or under a protocol held on testnets alone", () => {
  const rows = [eth("aave-v3"), sep("polaris"), sep("polaris")];
  assert.equal(testnetsStand(true, undefined, rows, onTestnet), true);
  assert.equal(testnetsStand(false, undefined, rows, onTestnet), false);
  assert.equal(testnetsStand(false, "aave-v3", rows, onTestnet), false);
  assert.equal(testnetsStand(false, "polaris", rows, onTestnet), true, "a direct link still lists them");
  assert.equal(testnetsStand(false, "polaris", [eth("aave-v3")], onTestnet), false, "nothing held, nothing to stand");
  assert.equal(testnetsStand(false, "mixed", [eth("mixed"), sep("mixed")], onTestnet), false);
});

test("the Protocol pill drops a testnet-only protocol while the switch is off, the chosen one kept", () => {
  const held = [
    { slug: "aave-v3", positions: 1 },
    { slug: "polaris", positions: 2 },
  ];
  const rows = [eth("aave-v3"), sep("polaris"), sep("polaris")];
  assert.deepEqual(heldUnder(held, rows, true, undefined, onTestnet), held);
  assert.deepEqual(
    heldUnder(held, rows, false, undefined, onTestnet).map((h) => h.slug),
    ["aave-v3"],
  );
  assert.deepEqual(
    heldUnder(held, rows, false, "polaris", onTestnet).map((h) => h.slug),
    ["aave-v3", "polaris"],
  );
});

test("the hidden line says it once, in the singular for one position", () => {
  assert.equal(hiddenTestnetLine(["Sepolia"], 1), "1 Sepolia position is hidden while Include testnets is off.");
  assert.equal(
    hiddenTestnetLine(["Sepolia", "Sepolia"], 2),
    "2 Sepolia positions are hidden while Include testnets is off.",
  );
  assert.equal(
    hiddenTestnetLine(["Sepolia", "Holesky"], 3),
    "3 testnet positions are hidden while Include testnets is off.",
  );
});
