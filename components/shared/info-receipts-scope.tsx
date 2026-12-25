"use client";

// The one receipts scope over an About page's text: a <Prov> outside a scope
// registers nothing, so the inspector could not open it. The page is drawn on
// the server and its sections with a ⋮ keep their own scope inside this one.

import type { ReactNode } from "react";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";

export function InfoReceiptsScope({ children }: { children: ReactNode }) {
  const registry = useReceiptRegistry();
  return <ProvReceiptsScope registry={registry}>{children}</ProvReceiptsScope>;
}
