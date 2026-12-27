// Run by scripts/test/compound-v3-unread-card.test.mjs through tsx: the cells
// and the sheet of three Compound V3 events, the middle one a withdrawal with
// no balance after it.
import { h, markup } from "./market-loaders.mjs";

const { useCompoundCells } = await import("@/components/protocol/compound/compound-event-detail");
const { CompoundFlowReplayContext } = await import("@/components/protocol/compound/compound-ledger");
const { CompoundBalanceReadProvider } = await import("@/components/protocol/compound/balance-read");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { compoundFlowReplay, compoundFlowTimeline, compoundFocusEvents } = await import("@/lib/compound/flows");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");

const base = "0xbase";
const NOW = 1_790_000_000;
const row = (i, delta, after) => ({
  id: `b${i}`,
  tx: `b${i}`,
  ts: NOW - (90 - i) * 86_400,
  block: 20_000_000 + i,
  kind: delta > 0 ? "supply" : "withdraw",
  isBase: true,
  token: base,
  symbol: "USDC",
  delta,
  baseAfter: after,
  units: { delta: BigInt(delta) * 1_000_000n, after: after == null ? null : BigInt(after) * 1_000_000n, interest: 0n },
  baseUnsettled: false,
  prices: { [base]: 1 },
});
const rows = [row(0, 500_000, 500_000), row(30, -504_487, null), row(60, 100, 100)];
const o = { baseToken: base, baseSymbol: "USDC", baseDecimals: 6, comet: base, now: NOW, wallet: base };
const rp = compoundFlowReplay(rows, o);
const focus = { model: buildFlowModel(compoundFlowTimeline(rows, o)), events: compoundFocusEvents(rp), read: "done" };

const out = {};
function Cells({ r }) {
  const got = useCompoundCells({
    ctx: {
      protocol: "compound",
      market: "cusdcv3",
      eventType: r.kind,
      isBase: true,
      assetSymbol: "USDC",
      assetsDelta: String(r.delta),
      ...(r.baseAfter == null ? {} : { baseAfter: String(r.baseAfter) }),
    },
    blockNumber: r.block,
    timestamp: r.ts,
    eventId: r.id,
    label: "Withdraw",
  });
  out[r.id] = {
    cells: got.cells.map((c) => ({ side: c.key, value: c.value })),
    sides: got.sheet?.sides?.map((s) => ({ side: s.side, total: s.total, before: s.before ?? null, repaid: s.repaid })),
    risk: got.sheet?.risk?.map((x) => x.value),
  };
  return null;
}
for (const r of rows)
  markup(
    h(
      CompoundBalanceReadProvider,
      { value: "unread" },
      h(
        FlowFocusContext.Provider,
        { value: focus },
        h(CompoundFlowReplayContext.Provider, { value: rp }, h(Cells, { r })),
      ),
    ),
  );
console.log(JSON.stringify(out, (_, v) => (v?.$$typeof ? "" : v)));
