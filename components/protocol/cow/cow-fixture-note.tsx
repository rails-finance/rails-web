// The line over a CoW page read from saved data (lib/cow/page-fixture.ts).

export function CowFixtureNote({ prices = false }: { prices?: boolean }) {
  return (
    <p
      className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
      role="note"
      data-cow-fixture=""
    >
      {prices
        ? "Fixture data: saved swaps with made-up prices and dates."
        : "Fixture data: a trade from a saved settlement, its date estimated."}
    </p>
  );
}
