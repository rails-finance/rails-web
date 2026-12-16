// Lido Lend's fixture context: under LIDO_LEND_FIXTURES every
// Lido Lend page answers from lib/lido-lend/fixtures.ts, so every one is a
// fixture page and its shared client reads make no request
// (components/shared/page-fixture.tsx).
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { lidoLendFixtures } from "@/lib/sources/api/lido-lend";

export default function LidoLendLayout({ children }: { children: React.ReactNode }) {
  return (
    <PageFixtureProvider value={lidoLendFixtures() ? { name: "lido-lend" } : null}>{children}</PageFixtureProvider>
  );
}
