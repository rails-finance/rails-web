// The line a Lido Lend page draws while its reads are answered from fixtures
// (development only; lib/sources/api/lido-lend.ts).
export function LidoLendFixtureNote() {
  return (
    <p
      className="mt-4 rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
      data-lido-lend-fixtures=""
    >
      Fixture data: the market&rsquo;s totals are the chain&rsquo;s at block 26,562,491, and the positions and their
      events are made up to show each kind of row.
    </p>
  );
}

/** rails-server is still seeding Lido Lend's history (its 503 `incomplete`):
 *  the page says so in place of the figures. */
export function LidoLendHistoryLoadingNote() {
  return (
    <p
      className="mt-4 rounded-md border border-rb-300 px-3 py-2 text-sm text-rb-500 dark:border-rb-700"
      data-lido-lend-loading=""
    >
      Lido Lend&rsquo;s history is still loading into Rails&rsquo; index. The positions and their events show once it
      has caught up with the chain; try again later.
    </p>
  );
}
