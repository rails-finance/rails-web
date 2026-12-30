// Run by scripts/test/lido-sheet-adds-up.test.mjs through tsx: the figures of
// every saved Lido transaction with more than one transfer, as each transfer's
// sheet states them and as their group's does (components/protocol/lido/
// lido-sheet.tsx, components/shared/group-sheet.tsx).
import { readFileSync } from "node:fs";
import { lidoSheet } from "@/components/protocol/lido/lido-sheet";
import { mergeGroupSheet } from "@/components/shared/group-sheet";
import { rowEth, lidoStakes } from "@/lib/lido/stake-after";
import { transferKinds } from "@/lib/lido/history";

const side = (sheet) => {
  const s = sheet.sides[0];
  const figure = (r) => ({
    key: r.key,
    label: r.label,
    text: r.amount.text,
    value: r.amount.value,
    symbol: r.amount.symbol,
  });
  return { before: s.before?.amount.value ?? null, rows: s.rows.map(figure), after: s.totalAmount.value };
};
const out = [];
let selfGroup;
for (const name of ["sample", "position"]) {
  const { history, stake } = JSON.parse(
    readFileSync(new URL(`../fixtures/lido-history/${name}.json`, import.meta.url), "utf8"),
  );
  const kinds = transferKinds(history.rows);
  const stakes = lidoStakes(history, stake);
  const txs = Map.groupBy(
    history.rows.map((_, i) => i),
    (i) => history.rows[i].txHash,
  );
  // A transfer to self grouped with the one sent after it.
  const self = history.rows.findIndex((r) => r.direction === "self");
  if (self > 0) {
    const cards = [self, self - 1].map((i) => ({
      id: String(i),
      number: i + 1,
      sheet: lidoSheet({ row: history.rows[i], kind: kinds[i], stake: stakes.rows[i], read: history }),
    }));
    selfGroup = {
      sent: history.rows[self - 1],
      sheets: cards.map((c) => c.sheet && side(c.sheet)),
      moves: cards[0].sheet?.sides[0].rows.map((r) => r.move?.amount),
      group: side(mergeGroupSheet(cards, "Group")),
    };
  }
  for (const [tx, is] of txs) {
    if (is.length < 2) continue;
    const cards = is.map((i) => ({
      id: String(i),
      number: i + 1,
      sheet: lidoSheet({ row: history.rows[i], kind: kinds[i], stake: stakes.rows[i], read: history }),
    }));
    out.push({
      tx: `${name} ${tx.slice(0, 10)}`,
      moved: is.map((i) => ({
        wei: String((history.rows[i].direction === "in" ? 1n : -1n) * rowEth(history.rows[i])),
        kind: kinds[i],
      })),
      sheets: cards.map((c) => c.sheet && side(c.sheet)),
      group: cards[0].sheet && side(mergeGroupSheet([...cards].reverse(), "Group")),
    });
  }
}
process.stdout.write(JSON.stringify({ txs: out, selfGroup }));
