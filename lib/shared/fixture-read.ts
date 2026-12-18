// A position page's fixture read (`?fixture=`): the block and time of the
// fixture's newest event, which the page states in place of the index head it
// does not read. Client-safe and import-free.

export interface FixtureRead {
  block: number;
  at: number;
}

export function fixtureReadOf(t: { events: { blockNumber: number; timestamp: number }[] | null }): FixtureRead | null {
  const last = (t.events ?? []).reduce<{ blockNumber: number; timestamp: number } | null>(
    (a, e) => (a == null || e.blockNumber > a.blockNumber ? e : a),
    null,
  );
  return last ? { block: last.blockNumber, at: last.timestamp } : null;
}
