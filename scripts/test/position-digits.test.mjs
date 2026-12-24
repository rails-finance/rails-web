// A live position's figures from the integers its chain read answers: Morpho's
// worth, debt and room, and a Comet's room and liquidation point.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { morphoPositionDigits } = await import("../../lib/morpho/position-digits.ts");
const { compoundPositionDigits } = await import("../../lib/compound/position-digits.ts");
const { figureReceipt } = await import("../../lib/shared/figure-receipt.ts");
const { decimalProduct } = await import("../../lib/utils/format.ts");

const E = (n) => BigInt(10) ** BigInt(n);

// 20.123456789012345678 of an 18-decimal collateral against a 6-decimal loan.
const collateralRaw = "20123456789012345678";
const oraclePriceRaw = "2641651865286482714412345123"; // 2,641.65… at 36 + 6 − 18 = 24 places
const shares = BigInt("30123456789012345");
const [assets, allShares] = [BigInt("987654321987654"), BigInt("912345678912345678901")];
const debtRaw = (shares * (assets + BigInt(1)) + allShares + E(6) - BigInt(1)) / (allShares + E(6));
const worthRaw = BigInt(collateralRaw) * BigInt(oraclePriceRaw);
const maxRaw = ((worthRaw / E(36)) * BigInt("860000000000000000")) / E(18);
const morpho = {
  collateralRaw,
  oraclePriceRaw,
  borrowSharesRaw: String(shares),
  totalBorrowAssetsRaw: String(assets),
  totalBorrowSharesRaw: String(allShares),
  lltv: 0.86,
  loanDecimals: 6,
  collateralValue: 20.123456789012345678 * 2641.651865286482714412345,
  currentDebt: Number(debtRaw) / 1e6,
  maxBorrow: Number(maxRaw) / 1e6,
};
const scaled = (raw, places) => {
  const d = String(raw).padStart(places + 1, "0");
  return `${d.slice(0, -places)}.${d.slice(-places)}`.replace(/\.?0+$/, "");
};

test("Morpho: the worth, the debt and the room are the contract's integers", () => {
  assert.deepEqual(morphoPositionDigits(morpho), {
    collateralValue: { digits: scaled(worthRaw, 42) },
    debt: { digits: scaled(debtRaw, 6) },
    maxBorrow: { digits: scaled(maxRaw, 6) },
    room: { digits: scaled(maxRaw - debtRaw, 6) },
  });
});

test("Morpho: an answer kept without the price's integer leaves the worth and the room approximate", () => {
  const { oraclePriceRaw: _, ...kept } = morpho;
  assert.deepEqual(Object.keys(morphoPositionDigits(kept)), ["debt"]);
  const { info } = figureReceipt({ kind: "chain-derived", summary: "Room." }, 12.5, morphoPositionDigits(kept).room);
  assert.match(info.summary, /The last digits are approximate\.$/);
});

test("Morpho: integers that give another figure than the read's are not its digits", () => {
  assert.equal(
    morphoPositionDigits({ ...morpho, collateralValue: morpho.collateralValue + 1 }).collateralValue,
    undefined,
  );
});

test("Morpho: past the line there is no room", () => {
  const over = { ...morpho, lltv: 0.001, maxBorrow: Number(((worthRaw / E(36)) * E(15)) / E(18)) / 1e6 };
  assert.deepEqual(morphoPositionDigits(over).room, { digits: "0" });
});

const asset = (balanceRaw, price) => ({
  decimals: 18,
  balanceRaw,
  price,
  borrowCollateralFactor: 0.9,
  liquidateCollateralFactor: 0.93,
});
const comet = {
  basePrice: 1,
  baseDecimals: 18,
  borrowBalanceRaw: "1000000000000000001",
  collateral: [asset("2000000000000000003", 1.17654321), asset("1000000000000000007", 1.0511)],
  borrowCapacity: 2 * 1.17654321 * 0.9 + 1.0511 * 0.9,
  liquidationCapacity: 2 * 1.17654321 * 0.93 + 1.0511 * 0.93,
  debtValue: 1,
};
const weighed = (factor) =>
  // 18 + 8 + 2 places.
  BigInt("2000000000000000003") * BigInt(117654321) * factor +
  BigInt("1000000000000000007") * BigInt(105110000) * factor;

test("Compound V3: the room and the liquidation point, where the base is the unit", () => {
  assert.deepEqual(compoundPositionDigits(comet), {
    liquidationPoint: { digits: scaled(weighed(BigInt(93)), 28) },
    room: { digits: scaled(weighed(BigInt(90)) - BigInt("1000000000000000001") * E(10), 28) },
  });
  assert.deepEqual(compoundPositionDigits({ ...comet, basePrice: 0.99981 }), {});
});

test("a figure without digits is approximate however short it prints, a zero and a whole count of units are not", () => {
  const info = { kind: "derived", summary: "A sum." };
  const said = (...a) => /approximate/.test(figureReceipt(info, ...a).info.summary);
  assert.equal(said(12.5), true);
  assert.equal(said(0), false);
  assert.equal(said(12.5, undefined, 6), false);
  assert.equal(said(12.5, undefined, 18), true);
});

test("a product keeps every digit", () => {
  assert.equal(decimalProduct(["1.5", "-2.25", "4"]), "-13.5");
  assert.equal(decimalProduct(["1e3", "2"]), null);
});
