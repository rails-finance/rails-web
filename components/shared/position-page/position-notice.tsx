"use client";

// How a position page's notice draws its sentences: the ones that warn of a
// liquidation in a caution box, the rest on one line under it, with the
// receipts of the figures in them. Nothing where there is nothing to say.

import { Fragment, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";

/** A sentence with the key a list draws it by (`data-notice-line`). */
export interface NoticeSentence {
  id: string;
  node: ReactNode;
}

/** A sentence saying a read failed or was refused ("unread", "unread-debt",
 *  "health-unread", "refused") or that an asset had no price at the read
 *  ("no-price"), drawn in the secondary grey. */
const saysRead = (id: string) => /(^|-)unread($|-)|^refused$|^no-price$/.test(id);

export function PositionNotice({
  caution,
  lines,
}: {
  caution: readonly NoticeSentence[];
  lines: readonly NoticeSentence[];
}) {
  const registry = useReceiptRegistry();
  if (caution.length === 0 && lines.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div className="space-y-3" data-position-notice="">
        {caution.length > 0 && (
          <div
            className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
            data-notice-caution=""
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
              {caution.map((s) => (
                <p key={s.id} data-notice-line={s.id}>
                  {s.node}
                </p>
              ))}
            </div>
          </div>
        )}
        {lines.length > 0 && (
          <p className="text-sm text-ink-body">
            {lines.map((s, i) => (
              <Fragment key={s.id}>
                {i > 0 && " "}
                <span data-notice-line={s.id} className={saysRead(s.id) ? "text-rb-500" : undefined}>
                  {s.node}
                </span>
              </Fragment>
            ))}
          </p>
        )}
      </div>
    </ProvReceiptsScope>
  );
}
