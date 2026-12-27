// The debts a position page's live read finds that its events do not show, off
// the page's React tree: the wrapper that tells every past figure of them
// (components/shared/unlisted-debt-context.tsx UnseenDebtProvider) and the
// overview's live read. The page says the first in its overview; the reason
// for a past figure's "—" stands in that event's Figures, drawn once opened.

/** Runs in the page. `{ read, symbols }`: whether the overview `hook` names
 *  holds a live read, and the debts' assets; null for what was not found. */
export function unseenDebts(hook) {
  const at = document.querySelector("main");
  const key = at && Object.keys(at).find((k) => k.startsWith("__reactFiber$"));
  if (!key) return { read: null, symbols: null };
  let top = at[key];
  while (top.return) top = top.return;
  let read = null;
  let symbols = null;
  const todo = [top.stateNode?.current ?? top];
  while (todo.length) {
    const f = todo.pop();
    const p = f.memoizedProps;
    if (p && typeof p === "object") {
      if (Array.isArray(p.debts) && "children" in p) symbols = [...new Set(p.debts.map((d) => d.symbol))];
      if (p.hook === hook && "chain" in p) read = p.chain != null;
    }
    if (f.sibling) todo.push(f.sibling);
    if (f.child) todo.push(f.child);
  }
  return { read, symbols };
}
