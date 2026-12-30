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
let unrated;
let ownUnrated;
const HELD = { stethShares: "0", wstethBalance: "0", totalEth: "0" };
/** The first sheet of a transaction whose other wstETH transfers are `eths`, a row's worth each. */
const withOthers = (history, stake, eths) => {
  const own = history.rows.find((r) => r.token === "steth" && r.direction === "in" && r.shares != null);
  const others = eths.map((eth, i) => ({
    ...own,
    token: "wsteth",
    logIndex: own.logIndex + 1 + i,
    amount: "1000000000000000000",
    shares: "1000000000000000000",
    eth,
  }));
  const rows = [own, ...others];
  const at = {
    shares: 10n ** 18n,
    eth: 10n ** 18n,
    from: { ...HELD, block: own.block },
  };
  const sheet = lidoSheet({ row: own, kind: "received", stake: { before: at, after: at, tx: rows }, read: history });
  return sheet.sides[0].rows
    .filter((r) => r.key.startsWith("others-"))
    .map((r) => ({
      label: r.label,
      text: r.amount.text,
      tip: r.tip,
      says: r.amount.info.words.says,
      summary: r.amount.info.summary,
      inputs: r.amount.info.inputs?.length ?? 0,
      parts: r.parts.length,
    }));
};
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
  const sent = history.rows.findIndex((r) => r.token === "wsteth" && r.eth == null);
  if (sent >= 0) {
    const row = history.rows[sent];
    const after = { shares: 1n, eth: 1n, from: { ...HELD, block: row.block } };
    const sheetOf = (r) => lidoSheet({ row: r, kind: "sent", stake: { before: null, after, tx: [r] }, read: history });
    const sheet = sheetOf(row);
    const groupRows = (g) =>
      g.sides[0].rows.map((r) => ({
        label: r.label,
        text: r.amount.text,
        symbol: r.amount.symbol,
        says: r.amount.info.words.says,
      }));
    const group = mergeGroupSheet(
      [1, 2].map((n) => ({ id: String(n), number: n, sheet })),
      "Group",
    );
    ownUnrated = {
      rows: sheet.sides[0].rows.map((r) => ({ text: r.amount.text, tip: r.tip, says: r.amount.info.words.says })),
      group: group && groupRows(group),
      // One more, which a report rates.
      withRated: groupRows(
        mergeGroupSheet(
          [sheet, sheet, sheetOf({ ...row, logIndex: row.logIndex + 1, eth: "1200000000000000000" })].map((s, i) => ({
            id: String(i),
            number: i + 1,
            sheet: s,
          })),
          "Group",
        ),
      ),
    };
  }
  unrated ??= {
    one: withOthers(history, stake, ["1200000000000000000", null, "1100000000000000000"]),
    none: withOthers(history, stake, ["1200000000000000000", "1100000000000000000"]),
    all: withOthers(history, stake, [null, null]),
  };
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
process.stdout.write(JSON.stringify({ txs: out, selfGroup, unrated, ownUnrated }));
