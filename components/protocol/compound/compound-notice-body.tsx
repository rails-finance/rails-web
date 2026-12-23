"use client";

// How a Compound account's notice draws its sentences (Compound V3's and
// Compound V2's): the ones that warn of a liquidation in a caution box, the
// rest on one line under it. Nothing where there is nothing to say.

import { Fragment, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

/** A sentence with the key a list draws it by. */
export interface CompoundSentence {
  id: string;
  node: ReactNode;
}

export function CompoundNoticeBody({
  caution,
  lines,
}: {
  caution: readonly CompoundSentence[];
  lines: readonly CompoundSentence[];
}) {
  if (caution.length === 0 && lines.length === 0) return null;
  return (
    <div className="space-y-3">
      {caution.length > 0 && (
        <div
          className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
          data-compound-past-line=""
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
            {caution.map((s) => (
              <p key={s.id}>{s.node}</p>
            ))}
          </div>
        </div>
      )}
      {lines.length > 0 && (
        <p className="text-sm text-rb-500" data-compound-account-notice="">
          {lines.map((s, i) => (
            <Fragment key={s.id}>
              {i > 0 && " "}
              <span data-compound-notice={s.id}>{s.node}</span>
            </Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
