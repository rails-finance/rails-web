// Run by scripts/test/lido-groups.test.mjs through tsx: how the saved Lido
// page's transfers settle into rows, and what each group's sheet states
// (lib/lido/timeline-runs.tsx, components/shared/group-sheet.tsx).
import { readFileSync } from "node:fs";
import { lidoSheet } from "@/components/protocol/lido/lido-sheet";
import { mergeGroupSheet } from "@/components/shared/group-sheet";
import { eventRowId, historyEvent, transferKinds } from "@/lib/lido/history";
import { lidoStakes } from "@/lib/lido/stake-after";
import { lidoRuns } from "@/lib/lido/timeline-runs";
import { settleRunRows } from "@/lib/shared/timeline-chunks";

const { history, stake } = JSON.parse(
  readFileSync(new URL("../fixtures/lido-history/position.json", import.meta.url), "utf8"),
);

/** The rows `rows` settle to, a run as its places among them. */
function settle(rows, held = rows.length) {
  const kinds = transferKinds(rows);
  const events = rows.map((r, i) => historyEvent(r, eventRowId(r), history.owner, kinds[i], kinds[i]));
  const at = new Map(events.map((e, i) => [e.id, i]));
  const runs = lidoRuns((id) => (at.get(id) < held ? { row: rows[at.get(id)], kind: kinds[at.get(id)] } : null));
  return {
    kinds,
    settled: settleRunRows(events, runs, () => true).map((r) =>
      r.kind === "run" ? r.events.map((e) => at.get(e.id)) : [r.flatIdx],
    ),
  };
}

const { kinds, settled } = settle(history.rows);
const stakes = lidoStakes(history, stake);
/** The one side of a group's sheet; `rowAt` answers a place's transfer. */
const sideOf = (is, rowAt = (i) => history.rows[i]) =>
  mergeGroupSheet(
    is.toReversed().map((i) => ({
      id: String(i),
      number: history.rows.length - i,
      sheet: lidoSheet({ row: rowAt(i), kind: kinds[i], stake: stakes.rows[i], read: history }),
    })),
    "Group",
  )?.sides[0];
const groups = settled
  .filter((is) => is.length > 1)
  .map((is) => {
    const s = sideOf(is);
    return {
      kind: kinds[is[0]],
      token: history.rows[is[0]].token,
      count: is.length,
      txs: new Set(is.map((i) => history.rows[i].txHash)).size,
      // Every transfer of the transactions it holds.
      moved: history.rows
        .filter((r) => is.some((i) => history.rows[i].txHash === r.txHash))
        .map((r) => (r.direction === "in" ? "" : "-") + (r.token === "steth" ? r.amount : r.eth)),
      own: is.map((i) => history.rows[i].amount),
      sheet: s && {
        before: s.before?.amount.value ?? null,
        rows: s.rows.map((r) => ({ key: r.key, text: r.amount.text, value: r.amount.value, symbol: r.amount.symbol })),
        after: s.totalAmount?.value ?? null,
      },
    };
  });

// The wstETH group, its newest transfer one that no oracle report rates.
const wrapped = settled.find((is) => is.length > 1 && history.rows[is[0]].token === "wsteth");
const worth = sideOf(wrapped, (i) =>
  i === wrapped[0] ? { ...history.rows[i], eth: null } : history.rows[i],
).rows.find((r) => r.amount.symbol === "ETH" && r.key !== "group-interest");

// A queue run past the end of a capped list: the older event an address names is in no group.
const sixty = settled.find((is) => is.length === 60).map((i) => history.rows[i]);
process.stdout.write(
  JSON.stringify({
    drawn: settled.length,
    listed: settled.flat().length,
    groups,
    worth: { label: worth.label, value: worth.amount.value },
    rated: wrapped.slice(1).map((i) => history.rows[i].eth),
    older: settle(sixty.slice(0, 7), 6).settled.map((is) => is.length),
    four: settle(sixty.slice(0, 4)).settled.length,
  }),
);
