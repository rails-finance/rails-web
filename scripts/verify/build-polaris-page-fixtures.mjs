// Writes scripts/fixtures/polaris-position-page/*.json, the Polaris CDP page's
// `?fixture=` files (lib/polaris/position-page-fixture.ts), from the CDPs saved
// in fixtures/polaris-flows.json. No network.
//
// `recorded` files hold a saved CDP as it was read. `made` files change its live
// read to reach a state no saved CDP was in, and say so in `made`.
//
//   node scripts/verify/build-polaris-page-fixtures.mjs

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "../fixtures/polaris-position-page");
const { read, fixtures } = JSON.parse(readFileSync(path.join(HERE, "fixtures/polaris-flows.json"), "utf8"));
const saved = (name) => structuredClone(fixtures.find((f) => f.name === name));

function write(file, name, { made, change } = {}) {
  const { market, id, now, rows, totalEvents, chain } = saved(name);
  const next = change ? change(chain) : chain;
  const body = { read, ...(made ? { made } : {}), market, id, now, totalEvents, chain: next, rows };
  writeFileSync(path.join(OUT, `${file}.json`), `${JSON.stringify(body, null, 2)}\n`);
}

/** The read at another pETH price: each leg of the price, and the ratio. */
function atPrice(c, by) {
  const scale = (raw) => ((BigInt(raw) * BigInt(Math.round(by * 1e9))) / 1_000_000_000n).toString();
  const price = {
    ...c.price,
    pethInDebt: c.price.pethInDebt * by,
    pethInDebtRaw: scale(c.price.pethInDebtRaw),
    curve: c.price.curve * by,
    curveRaw: scale(c.price.curveRaw),
    pethUsd: c.price.pethUsd * by,
  };
  return { ...c, price, icr: c.icr * by, icrRaw: scale(c.icrRaw) };
}

write("sample", "open-interest");
write("gold", "goldp-open");
write("settled", "settled-often");
write("repaid", "closed-repaid");
write("liquidated", "liquidated");
write("unread", "open-interest", { made: "the live read did not answer", change: () => null });
write("below", "open-interest", {
  made: "pETH at a price that puts the ratio at 110%",
  change: (c) => atPrice(c, 1.1 / c.icr),
});
write("defensive", "open-interest", {
  made: "the market in defensive mode",
  change: (c) => ({ ...c, defensiveMode: true, reserveToDebtRatio: 1.05 }),
});
write("other-minimum", "open-interest", {
  made: "a market whose MCR() is 120%",
  change: (c) => ({ ...c, mcr: 1.2 }),
});
write("owed", "open-interest", {
  made: "a stability gain larger than the debt, which leaves 25 owed to the holder",
  change: (c) => {
    const gain = BigInt(c.accruedStablesRaw) + BigInt(c.entireDebtRaw) + 25n * 10n ** 18n;
    return {
      ...c,
      entireDebt: -25,
      entireDebtRaw: (-25n * 10n ** 18n).toString(),
      accruedStables: Number(gain) / 1e18,
      accruedStablesRaw: gain.toString(),
      icr: null,
      icrRaw: "0",
    };
  },
});
