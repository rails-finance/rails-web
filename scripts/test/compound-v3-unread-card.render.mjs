// Run by scripts/test/compound-v3-unread-card.test.mjs through tsx: three
// Compound V3 events, the middle one a withdrawal with no balance after it:
// their sheets, then their cells and sentences on a page whose history was not
// read.
import { h, markup } from "./market-loaders.mjs";

const { useCompoundCells } = await import("@/components/protocol/compound/compound-event-detail");
const { CompoundFlowReplayContext } = await import("@/components/protocol/compound/compound-ledger");
const { CompoundBalanceReadProvider } = await import("@/components/protocol/compound/balance-read");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { compoundFlowReplay, compoundFlowTimeline, compoundFocusEvents } = await import("@/lib/compound/flows");
const { compoundEventProse } = await import("@/lib/compound/event-prose");
const { marketOf } = await import("@/lib/compound/asset-catalog");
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

const ctxOf = (r) => ({
  protocol: "compound",
  market: "cusdcv3",
  marketLabel: "USDC",
  eventType: r.kind,
  isBase: r.isBase,
  assetSymbol: r.symbol,
  assetsDelta: String(r.delta),
  ...(r.baseAfter == null ? {} : { baseAfter: String(r.baseAfter) }),
  ...(r.isBase ? {} : { collateralAfter: "3" }),
});
const out = {};
function Cells({ r, focus: at, name }) {
  const got = useCompoundCells({
    ctx: ctxOf(r),
    blockNumber: r.block,
    timestamp: r.ts,
    eventId: r.id,
    label: "Withdraw",
  });
  out[name] = at.model
    ? {
        sides: got.sheet?.sides?.map((s) => ({
          side: s.side,
          total: s.total,
          before: s.before ?? null,
          repaid: s.repaid,
        })),
        risk: got.sheet?.panels?.find((p) => p.panel === "risk")?.rows.map((x) => x.value),
      }
    : {
        sheet: got.sheet ?? null,
        cells: Object.fromEntries(
          got.cells.map((c) => [
            c.key,
            {
              none: c.value.none ?? null,
              unread: c.value.unread ?? null,
              after: c.value.after?.value ?? null,
              sub: (c.sub ?? []).map((x) => x.content).filter((x) => typeof x === "string"),
            },
          ]),
        ),
        said: compoundEventProse({ ctx: ctxOf(r), market: marketOf("cusdcv3"), siblings: [], self: {} }),
      };
  return null;
}
const draw = (r, at, name, read) => {
  const cells = h(
    FlowFocusContext.Provider,
    { value: at },
    h(CompoundFlowReplayContext.Provider, { value: at.model ? rp : null }, h(Cells, { r, focus: at, name })),
  );
  markup(read ? h(CompoundBalanceReadProvider, { value: read }, cells) : cells);
};
for (const r of rows) draw(r, focus, r.id, "unread");
// Ethereum's page asks for no balance again, and says nothing of one on its way.
draw(rows[1], focus, "ethereum");
const failed = { model: null, events: [], read: "failed" };
for (const r of rows) draw(r, failed, `${r.id}-failed`);
draw(row(70, 200, null), failed, "supply-failed");
draw({ ...row(80, -1, null), kind: "withdraw_collateral", isBase: false, symbol: "WETH" }, failed, "coll-failed");
draw(row(85, -500, -300), failed, "owes-failed");
console.log(JSON.stringify(out, (_, v) => (v?.$$typeof ? "" : v)));
