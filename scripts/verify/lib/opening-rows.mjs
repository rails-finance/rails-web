// What a position page holds when it opens, worked out from the whole answer.
// ----------------------------------------------------------------------------
// A page read by place opens on the history's newest 60 rows
// (lib/shared/timeline-place-load.ts), a row being an event or a folder. Those
// below the first block nothing older shares go to the opening balance
// (`cutAbove`, lib/shared/timeline-place.ts). Its Markdown snapshot lists the
// newest 50 of the events among the rows left, and says how many are inside
// the folders among them (lib/shared/markdown-history.ts).

const OPENING_ROWS = 60;
const MARKDOWN_ROWS = 50;

/** The events the snapshot lists and the folder members it says it leaves out,
 *  from a grouped answer: its `rowPlan` and its `events`, both oldest first. */
export function openingSnapshot({ rowPlan, events }) {
  let next = 0;
  const all = rowPlan.map((r) => {
    if (r.kind === "folder") return { from: r.folder.firstBlock, to: r.folder.lastBlock, members: r.folder.count };
    const block = events[next++].blockNumber;
    return { from: block, to: block, members: 0 };
  });
  let rows = all.slice(-OPENING_ROWS);
  if (rows.length < all.length) {
    let top = rows[0].to;
    for (let i = 1; i < rows.length; i++) {
      if (top < rows[i].from) {
        rows = rows.slice(i);
        break;
      }
      top = Math.max(top, rows[i].to);
    }
  }
  return {
    listed: Math.min(MARKDOWN_ROWS, rows.filter((r) => r.members === 0).length),
    inFolders: rows.reduce((n, r) => n + r.members, 0),
  };
}
