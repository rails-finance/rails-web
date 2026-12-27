// A page's content under its holder's facts. Rendered once the page's own
// reads are done, so the wait counts from there (lib/shared/holder-facts.ts).
// SERVER-ONLY.

import type { ReactNode } from "react";
import type { HolderFactsRead } from "@/lib/shared/holder-facts";
import { HolderFactsProvider } from "@/components/shared/holder-facts";

export async function HolderFactsGate({
  read,
  children,
}: {
  /** Null on a fixture page, whose address is made up. */
  read: HolderFactsRead | null;
  children: ReactNode;
}) {
  return <HolderFactsProvider value={(await read?.settle()) ?? null}>{children}</HolderFactsProvider>;
}
