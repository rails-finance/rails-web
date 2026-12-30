// What an event's transaction did besides it, for the sentence that names it:
// the Aave family's figures are read around the whole transaction.

interface Row<C> {
  id: string;
  context: { data: C };
}

/** The other events' acts, each act and asset once ("supplied WETH and
 *  borrowed USDT"), or null where there are none. `act`: an event's own words,
 *  null for a kind the sentence leaves out. */
export function siblingActs<C>(
  id: string | undefined,
  siblings: readonly Row<C>[] | undefined,
  act: (ctx: C) => string | null,
  and: string,
): string | null {
  if (id == null) return null;
  const acts = [...new Set((siblings ?? []).flatMap((s) => (s.id === id ? [] : (act(s.context.data) ?? []))))];
  return acts.length <= 1 ? (acts[0] ?? null) : `${acts.slice(0, -1).join(", ")} ${and} ${acts.at(-1)}`;
}
