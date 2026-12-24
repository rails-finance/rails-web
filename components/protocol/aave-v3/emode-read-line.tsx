"use client";

// An account's e-mode changes are a read of their own: once it has failed, the
// list says so over its rows, and says what the next read gave.

import { TryAgain } from "@/components/shared/try-again";

export function EmodeReadLine({
  read,
  rows,
  ask,
}: {
  read: "reading" | "failed" | "done";
  /** The e-mode changes the read gave. */
  rows: number;
  ask: () => void;
}) {
  return (
    <div className="flex text-sm text-rb-500" data-emode-read={read}>
      {read === "failed" ? (
        <TryAgain ask={ask}>Any e-mode changes were not read.</TryAgain>
      ) : (
        <span role="status">
          {read === "reading"
            ? "Reading the e-mode changes…"
            : rows > 0
              ? "The e-mode changes are in the list."
              : "This account has made no e-mode changes."}
        </span>
      )}
    </div>
  );
}
