// The word MakerDAO's listing row, wallet card and share image give one vault,
// for makerdao-ended-status.test.mjs. Run through tsx, because the modules
// import through `@/`; `server-only` throws outside a server bundle.
import Module, { register } from "node:module";

const stub = `export const resolve = (s, c, next) =>
  s === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(s, c);`;
register(`data:text/javascript,${encodeURIComponent(stub)}`);
const load = Module._load;
Module._load = (id, ...rest) => (id === "server-only" ? {} : load(id, ...rest));

const { buildMakerVaultRows } = await import("@/lib/sources/api/makerdao-vaults");
const { makerdao } = await import("@/lib/wallet/families/ethereum-single");
const { makerShareCardModel } = await import("@/lib/makerdao/share-card");
const { MAKER_POSITIONS_TABLE } = await import("@/components/protocol/makerdao/positions-table");

const raw = (liquidated, more = {}) => ({
  urn: "0x" + "ab".repeat(20),
  ilk: "ETH-A",
  ink_wei: "0",
  art_wei: "0",
  event_count: "6",
  first_block: "1",
  last_block: "2",
  cdp: "77",
  owner_eoa: "0x" + "cd".repeat(20),
  liquidated,
  rate: "1000000000000000000000000000",
  price_usd: "3000",
  peak_ink_wei: "5000000000000000000",
  peak_debt_dai_wei: "4000000000000000000000",
  tx_count: 6,
  last_event_ts: "1700000000",
  ...more,
});
const words = async (card) => {
  const [summary] = buildMakerVaultRows([card]);
  // The wallet's own column holds the word its card does.
  const [w] = await makerdao.shape([
    { positionId: "77", href: "/x", status: summary.status, card, collateralUsd: null, debtUsd: null },
  ]);
  return {
    table: MAKER_POSITIONS_TABLE.status(summary).word,
    past: MAKER_POSITIONS_TABLE.pastLiquidations(summary),
    wallet: w.card.row.status,
    result: w.history?.result ?? null,
    share: makerShareCardModel({ summary, chain: null }, "77").status,
  };
};
process.stdout.write(
  JSON.stringify({
    // Seized once, filled again and emptied by its owner.
    before558: await words(raw(true, { status: "liquidated" })),
    after558: await words(raw(true, { status: "closed" })),
    absent: await words(raw(true)),
    absentNever: await words(raw(false)),
    // The balance decides open, and the index can still say open on an empty vault.
    held: await words(raw(true, { status: "liquidated", ink_wei: "2000000000000000000" })),
    behind: await words(raw(true, { status: "open" })),
  }),
);
