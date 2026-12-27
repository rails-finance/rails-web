// Run by scripts/test/market-note-words.test.mjs through tsx (`@/` imports):
// each kind of rate note's explanation, printed as JSON.
import { rateStepWords } from "@/lib/shared/market-note-words";
import { aaveFamilyRateStepProv } from "@/lib/aave-v3/market-note-provenance";

const JUN_24 = Date.UTC(2025, 5, 24, 9) / 1000;
const DAY = 86_400;
const point = (kind, timestamp, value) => ({
  block: 1,
  timestamp,
  value,
  txHash: "0x1",
  logIndex: 0,
  wallet: "",
  kind,
});
const note = (over, a = ["borrow", JUN_24, 0.0812], b = ["repay", JUN_24 + 3 * DAY, 0.0395]) => ({
  kind: "rate-step",
  protocol: "aave-v3",
  side: "borrow",
  marketSymbol: "USDT",
  marketName: "Aave V3 Core",
  from: point(...a),
  to: point(...b),
  deltaPp: (b[2] - a[2]) * 100,
  setsBetween: null,
  observed: { from: null, to: null },
  ...over,
});
const live = ["head", JUN_24 + 90 * DAY];
const interest = { debt: 1000, before: 81, after: 40, atBlock: 1 };
const maker = { protocol: "makerdao", marketSymbol: "wstETH", marketName: "WSTETH-B", side: undefined };
const polaris = { protocol: undefined, marketSymbol: "USDp", marketName: undefined, side: undefined };
const path = { min: 0.02, max: 0.09, average: 0.061 };

const cases = {
  aave: note({}),
  aaveSupply: note({ side: "supply" }, ["supply", JUN_24, 0.02], ["withdraw", JUN_24 + 400 * DAY, 0.05]),
  aaveSameDay: note({}, undefined, ["repay", JUN_24 + 3600, 0.02]),
  aaveLive: note({ live: true }, undefined, [...live, 0.09]),
  aaveLiveFlat: note({ live: true }, undefined, [...live, 0.0812]),
  aaveLiveSlight: note({ live: true }, ["borrow", JUN_24, 0.081151], [...live, 0.081249]),
  gho: note({ marketSymbol: "GHO" }),
  spark: note({ protocol: "spark", marketSymbol: "WETH", marketName: "Spark", interest }),
  sparkDai: note({ protocol: "spark", marketSymbol: "DAI", marketName: "Spark", interest, live: true }, undefined, [
    ...live,
    0.09,
  ]),
  maker: note({ ...maker, setsBetween: 1, path, interest }, ["frob-open", JUN_24, 0.02], undefined),
  makerRun: note(
    { ...maker, setsBetween: 3, steps: 2, path, interest },
    ["frob", JUN_24, 0.02],
    ["grab", JUN_24 + 9 * DAY, 0.09],
  ),
  makerOwedNothing: note({ ...maker, setsBetween: 2, path, owedNothing: true }, ["frob", JUN_24, 0.02], undefined),
  makerLive: note({ ...maker, path, live: true }, ["frob", JUN_24, 0.02], [...live, 0.09]),
  polaris: note({ ...polaris, interest, setsBetween: 14 }, ["open", JUN_24, 0.06], ["adjust", JUN_24 + 5 * DAY, 0]),
  polarisRun: note({ ...polaris, steps: 3 }, ["open", JUN_24, 0.08], ["close", JUN_24 + 5 * DAY, 0]),
};
const receipt = (marketSymbol) =>
  aaveFamilyRateStepProv(note({ marketSymbol, live: true }, undefined, [...live, 0.09]), "rate").summary;
console.log(
  JSON.stringify({
    words: Object.fromEntries(Object.entries(cases).map(([k, n]) => [k, rateStepWords(n)])),
    receipts: { usdt: receipt("USDT"), gho: receipt("GHO") },
  }),
);
