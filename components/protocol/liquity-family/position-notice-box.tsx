"use client";

// The notice under a Liquity-family Trove's overview: its statements, one a
// line, with the receipts of the figures in them.

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";

/** Nothing where nothing is to be said. */
export function PositionNoticeBox({ said }: { said: ReactNode[] }) {
  const registry = useReceiptRegistry();
  if (said.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div
        className="notice-caution flex items-start gap-2 p-3 text-sm leading-relaxed text-caution-700 dark:text-caution-400"
        data-anatomy="Z1.1"
        data-trove-position-notice=""
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1 space-y-1">
          {said.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      </div>
    </ProvReceiptsScope>
  );
}
