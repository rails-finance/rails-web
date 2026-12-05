// The line a Lido Lend page draws while its reads are answered from fixtures
// (development only; lib/sources/api/lido-lend.ts).
export function LidoLendFixtureNote() {
  return (
    <p
      className="mt-4 rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
      data-lido-lend-fixtures=""
    >
      Fixture data: the market&rsquo;s totals are the chain&rsquo;s at block 26,562,491, and the positions and their
      events are made up to show each kind of row. rails-server does not serve Lido Lend yet.
    </p>
  );
}
