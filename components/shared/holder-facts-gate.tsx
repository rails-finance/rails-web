// A page's content under its holder's facts. Rendered once the page's
// reads are done, so the wait counts from there (lib/shared/holder-facts.ts).
// SERVER-ONLY.

import type { ReactNode } from "react";
import type { HolderFactsRead } from "@/lib/shared/holder-facts";
import { HolderFactsProvider } from "@/components/shared/holder-facts";

export async function HolderFactsGate({
  read,
  found,
  children,
}: {
  /** Null on a fixture page, whose address is made up. */
  read: HolderFactsRead | null;
  /** Whether the page's reads found its position: only then is what the
   *  holder is stored. A promise is not waited for. */
  found: boolean | Promise<boolean>;
  children: ReactNode;
}) {
  return <HolderFactsProvider value={(await read?.settle(found)) ?? null}>{children}</HolderFactsProvider>;
}
