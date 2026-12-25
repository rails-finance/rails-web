// What a Liquity V1 page asks the event route for on a life whose reads are not
// stored, for liquity-v1-grouped-reads.test.mjs. Run through tsx, because the
// modules import through `@/`.
globalThis.window = globalThis;
const wallet = "0x4196d3479fda0ebed8b67ff8b3134dbf4c35f1a9";
const hash = (n) => `0x${String(n).padStart(64, "0")}`;
const readOf = (n) => ({
  txHash: hash(n),
  blockNumber: 100 + n,
  lusdMintedToOwner: "0",
  liquidation: null,
  priceUsd: 1500 + n,
});
const asked = [];
const failing = new Set();
globalThis.fetch = async (url) => {
  const q = new URL(url, "http://x").searchParams;
  const names = (q.get("blocks") ?? "").split(",").filter(Boolean);
  asked.push(names.length ? names : [q.get("tx")]);
  const n = (name) => Number(name.split(":")[1].slice(2));
  return {
    ok: true,
    json: async () =>
      names.length
        ? { reads: Object.fromEntries(names.map((k) => [k, failing.has(n(k)) ? null : readOf(n(k))])) }
        : readOf(Number(q.get("tx").slice(2))),
  };
};
const { loadLiquityV1EventRead, loadLiquityV1EventReads, seedLiquityV1Reads } = await import(
  "@/lib/liquity-v1/use-event-read"
);
const picks = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ tx: hash(from + i), block: 100 + from + i }));
const counts = () => asked.splice(0).map((a) => a.length);
const out = {};

// Thirty transactions, one of them already read by its card.
await loadLiquityV1EventRead(hash(3), wallet);
asked.splice(0);
const first = await loadLiquityV1EventReads(picks(1, 30), wallet);
out.first = { requests: counts(), read: first.size, price: first.get(hash(30)).priceUsd };

// The same ones again, and a card's: nothing is asked.
await loadLiquityV1EventReads(picks(1, 30), wallet);
await loadLiquityV1EventRead(hash(12), wallet);
out.again = counts();

// The flows and a liquidated life's outcome ask for the same ones at once.
await Promise.all([loadLiquityV1EventReads(picks(41, 60), wallet), loadLiquityV1EventReads(picks(41, 60), wallet)]);
out.together = counts();

// One that is not read is absent, and asked for once more.
failing.add(72);
const missed = await loadLiquityV1EventReads(picks(71, 73), wallet);
out.missed = { requests: counts(), read: [...missed.keys()].map((h) => Number(h.slice(2))) };

// A sample's wallet asks for nothing.
const sample = "0x00000000000000000000000000000000000000aa";
seedLiquityV1Reads(sample, { events: { [hash(1)]: readOf(1) }, surplus: {} });
const seeded = await loadLiquityV1EventReads(picks(1, 2), sample);
out.sample = { requests: counts(), read: seeded.size };

process.stdout.write(JSON.stringify(out));
