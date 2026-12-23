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
process.stdout.write(JSON.stringify({ served, askedServed, old, askedOld: asked, hash: [1, 2, 3, 4].map(hash) }));
