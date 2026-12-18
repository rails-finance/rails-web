// "Include testnets" (rails-ops ui-jobs 952): which chains, positions and Protocol pills stand
// while the switch is off, and the line that says what it hid.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { MAINNET_CHAIN_ID, SEPOLIA_CHAIN_ID, chainShownUnder, shownUnderTestnets } from "../../lib/shared/chains.ts";
import { heldUnder, hiddenTestnetLine, holdsTestnetsAlone, testnetsStand } from "../../lib/wallet/wallet-testnets.ts";

test("a chain shows under the switch: a mainnet always, a testnet while it is on", () => {
  assert.equal(chainShownUnder(true, MAINNET_CHAIN_ID), true);
  assert.equal(chainShownUnder(false, MAINNET_CHAIN_ID), true);
  assert.equal(chainShownUnder(true, SEPOLIA_CHAIN_ID), true);
  assert.equal(chainShownUnder(false, SEPOLIA_CHAIN_ID), false);
});

// The home directory's and the chooser's scope note count what the switch lets through (ui-jobs 1040):
// with it off, "Showing all N explorers" counts the mainnet tiles alone.
test("the counted roster drops a testnet's explorers while the switch is off", () => {
  const roster = [
    { id: "aave-v3", chainId: MAINNET_CHAIN_ID },
    { id: "polaris", chainId: SEPOLIA_CHAIN_ID },
  ];
  assert.deepEqual(
    shownUnderTestnets(false, roster).map((p) => p.id),
    ["aave-v3"],
  );
  assert.deepEqual(
    shownUnderTestnets(true, roster).map((p) => p.id),
    ["aave-v3", "polaris"],
  );
});

// The read's held list: every protocol the wallet holds, whatever the view is narrowed to.
const HELD = [
  { slug: "aave-v3", positions: 1, testnet: false },
  { slug: "polaris", positions: 2, testnet: true },
];

test("a protocol is held on testnets alone when every row and position it counts is a testnet's", () => {
  assert.equal(holdsTestnetsAlone([true, true], []), true);
  assert.equal(holdsTestnetsAlone([], [true]), true);
  assert.equal(holdsTestnetsAlone([true], [false]), false);
  assert.equal(holdsTestnetsAlone([false, true], []), false);
});

test("testnet rows stand with the switch on, or under a protocol held on testnets alone", () => {
  assert.equal(testnetsStand(true, undefined, HELD), true);
  assert.equal(testnetsStand(false, undefined, HELD), false);
  assert.equal(testnetsStand(false, "aave-v3", HELD), false);
  assert.equal(testnetsStand(false, "polaris", HELD), true, "a direct link still lists them");
  assert.equal(testnetsStand(false, "uniswap", HELD), false, "a protocol not held stands for nothing");
});

test("the Protocol pill drops a testnet-only protocol while the switch is off, the chosen one kept", () => {
  assert.deepEqual(heldUnder(HELD, true, undefined), HELD);
  assert.deepEqual(
    heldUnder(HELD, false, undefined).map((h) => h.slug),
    ["aave-v3"],
  );
  // The narrowed view ?protocol=aave-v3: the list still names Polaris, and the pill drops it.
  assert.deepEqual(
    heldUnder(HELD, false, "aave-v3").map((h) => h.slug),
    ["aave-v3"],
  );
  assert.deepEqual(
    heldUnder(HELD, false, "polaris").map((h) => h.slug),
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
