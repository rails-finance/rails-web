// The line over an IPOR Fusion page read from made-up data (lib/ipor-fusion/page-fixture.ts).

export function IporFusionFixtureNote({ roster = false }: { roster?: boolean }) {
  return (
    <p
      className="mb-5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
      role="note"
      data-ipor-fusion-fixture=""
    >
      {roster
        ? "Fixture data: each vault's total assets as the census saved them, with made-up share prices."
        : "Fixture data: every figure on this page is made up."}
    </p>
  );
}
