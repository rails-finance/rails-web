// What a Liquity V1 page asks the event route for once its timeline has been
// read, for liquity-v1-served-reads.test.mjs. Run through tsx, because the
// modules import through `@/`.
globalThis.window = globalThis;
const asked = [];
const wallet = "0x4196d3479fda0ebed8b67ff8b3134dbf4c35f1a9";
const hash = (n) => `0x${String(n).padStart(64, "0")}`;
const readOf = (n, priceUsd) => ({
  txHash: hash(n),
  blockNumber: 100 + n,
  priceUsd,
  sender: wallet,
  gas: { gasUsed: 500000, gasCostEth: 0.01 },
  borrowingFee: n === 1 ? "10" : null,
  lusdMintedToOwner: "0",
  lusdBurnedFromOwner: "0",
  reserveMinted: "0",
  reserveBurned: "0",
  ethToOwner: "0",
  liquidation: null,
});
globalThis.fetch = async (url) => {
  asked.push(new URL(url, "http://x").searchParams.get("tx"));
  return { ok: true, json: async () => readOf(2, 1600) };
};
const { buildLiquityV1Timeline } = await import("@/lib/sources/api/liquity-v1-timeline");
const { keepServedReads, loadLiquityV1EventRead } = await import("@/lib/liquity-v1/use-event-read");
const { liquityV1FlowEvents, liquityV1FlowTxs } = await import("@/lib/liquity-v1/flows");
const { liquityV1OutcomeTxs, liquityV1OwnerOutcome } = await import("@/lib/liquity-v1/owner-outcome");

const E18 = "000000000000000000";
const row = (n, action, debtAfter, debtBefore, more = {}) => ({
  block_timestamp: String(1_600_000_000 + n),
  block_number: String(100 + n),
  tx_index: 0,
  log_index: n,
  tx_hash: hash(n),
  tx_from: wallet,
  wallet,
  epoch: 0,
  action,
  coll_after: `5${E18}`,
  debt_after: `${debtAfter}${E18}`,
  coll_before: "0",
  debt_before: `${debtBefore}${E18}`,
  stake: null,
  price_usd: null,
  price_source: null,
  ...more,
});
/** The page's path: the rows, the reads they brought, then the flows' reads. */
const flowsOf = async (rows) => {
  const { events } = buildLiquityV1Timeline(rows, wallet);
  keepServedReads(wallet, events);
  const reads = new Map();
  for (const tx of liquityV1FlowTxs(events)) reads.set(tx, await loadLiquityV1EventRead(tx, wallet));
  const f = liquityV1FlowEvents({ events, reads, daily: null, surplus: null });
  return {
    prices: f.events.map((e) => e.price),
    fee: f.events[0].upfrontFee,
    gas: f.gas,
    held: events.map((e) => "eventRead" in e.context.data),
  };
};
const served = await flowsOf([
  row(1, "openTrove", 2210, 0, { event_read: readOf(1, 1500) }),
  row(2, "adjustTrove", 2210, 2210, { event_read: null }),
]);
const askedServed = asked.splice(0);
const old = await flowsOf([row(3, "openTrove", 2210, 0), row(4, "adjustTrove", 2210, 2210)]);
const askedOld = asked.splice(0);

/** The rows' events, their reads kept, and what a read of each `pick` gives. */
const readsOf = async (rows, pick) => {
  const { events } = buildLiquityV1Timeline(rows, wallet);
  keepServedReads(wallet, events);
  const reads = new Map();
  for (const tx of pick(events)) reads.set(tx, await loadLiquityV1EventRead(tx, wallet));
  return { events, reads, asked: asked.splice(0) };
};
const redeemed = { price_usd: "1450", price_source: "pricefeed-lastgoodprice" };

// A life that borrowed, was redeemed against, then liquidated.
const route = { trovesInTx: 1, share: "trove", recoveryMode: false, liquidator: wallet, liquidatorLusd: "200" };
const liq = await readsOf(
  [
    row(11, "openTrove", 2210, 0, { event_read: { ...readOf(11, 1500), lusdMintedToOwner: "2000" } }),
    row(12, "redemption", 1210, 2210, { coll_before: `6${E18}`, ...redeemed }),
    row(13, "liquidation", 0, 1210, {
      coll_before: `5${E18}`,
      coll_after: "0",
      event_read: { ...readOf(13, 260), liquidation: route },
    }),
  ],
  liquityV1OutcomeTxs,
);
const outcome = liquityV1OwnerOutcome(liq.events, liq.reads);

// A life its owner closed: the page prices the close from its read.
const close = await readsOf(
  [
    row(21, "openTrove", 2210, 0, { event_read: readOf(21, 1500) }),
    row(22, "redemption", 1210, 2210, redeemed),
    row(23, "closeTrove", 0, 1210, { event_read: { ...readOf(23, 1700), lusdBurnedFromOwner: "1010" } }),
  ],
  (events) => [events.at(-1).txHash],
);
const closeFlows = await flowsOf([
  row(21, "openTrove", 2210, 0, { event_read: readOf(21, 1500) }),
  row(22, "redemption", 1210, 2210, redeemed),
  row(23, "closeTrove", 0, 1210, { event_read: readOf(23, 1700) }),
]);
const askedCloseFlows = asked.splice(0);

// Reads that cannot stand for their row: no price, no liquidation, another transaction's.
const without = (n, key) => Object.fromEntries(Object.entries(readOf(n, 1500)).filter(([k]) => k !== key));
const partial = await readsOf(
  [
    row(31, "openTrove", 2210, 0, { event_read: without(31, "priceUsd") }),
    row(32, "adjustTrove", 2210, 2210, { event_read: without(32, "liquidation") }),
    row(33, "adjustTrove", 2210, 2210, { event_read: readOf(99, 1500) }),
  ],
  (events) => events.map((e) => e.txHash),
);

// A long life: every row that brought its read counts, and the cap is on the others.
const long = buildLiquityV1Timeline(
  Array.from({ length: 600 }, (_, i) =>
    row(1000 + i, "adjustTrove", 2210, 2210, i < 300 ? { event_read: readOf(1000 + i, 1500) } : {}),
  ),
  wallet,
).events;
const longTxs = liquityV1FlowTxs(long);

process.stdout.write(
  JSON.stringify({
    served,
    askedServed,
    old,
    askedOld,
    liquidation: { outcome, asked: liq.asked },
    close: {
      read: close.reads.get(hash(23)),
      asked: close.asked,
      prices: closeFlows.prices,
      askedFlows: askedCloseFlows,
    },
    partial: partial.asked,
    long: { read: longTxs.length, held: longTxs.filter((tx) => Number(tx.slice(2)) < 1300).length },
    hash: Object.fromEntries([1, 2, 3, 4, 31, 32, 33].map((n) => [n, hash(n)])),
  }),
);
