"use client";

// The line a slot the index fills draws when rails-server did not answer
// (rails-ops ui-jobs 461): the listing's rows, a position's history, the
// wallet's positions, the home page's stats, the vault index's rows. One
// component, so every slot words the outage the same way.
//
// Two forms. Where the chain filled the slot's figures, the line says so and
// offers nothing to press. Where nothing is shown, it offers Retry: the
// caller's own refetch where the slot has one, else a refresh of the server
// render. A read that answers with no rows keeps the slot's empty state; this
// line is only for a read that did not answer.

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";

const RETRY =
  "text-foreground underline underline-offset-2 hover:text-rb-700 dark:hover:text-rb-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm";

export function IndexNotice({
  chainFilled = false,
  words,
  onRetry,
  className = "text-sm text-rb-500",
}: {
  /** What the index answered, on a page where it did answer and the slot is
   *  still empty: in the outage's place, before Retry. */
  words?: string;
  /** The slot's figures were read from the chain: no Retry. */
  chainFilled?: boolean;
  /** The slot's own refetch; defaults to refreshing the server render. */
  onRetry?: () => void;
  className?: string;
}) {
  const router = useRouter();
  return (
    <p className={className} data-index-down={words ? undefined : chainFilled ? "chain" : "empty"} data-anatomy="H17">
      {chainFilled ? (
        "The index did not answer; the figures below are read from the chain."
      ) : (
        <>
          {words ?? "The index did not answer."}{" "}
          <button type="button" onClick={onRetry ?? (() => router.refresh())} className={RETRY}>
            Retry
          </button>
        </>
      )}
    </p>
  );
}

/** What a timeline with no event says: the index notice where its history was
 *  not read (`retry` reads it again; `unread` where the index did answer), else
 *  the page's words. */
export function EmptyHistory({ retry, unread, label }: { retry?: () => void; unread?: string; label?: ReactNode }) {
  return retry ? (
    <IndexNotice className="" words={unread} onRetry={retry} />
  ) : (
    (label ?? "No transaction history available.")
  );
}

/** In the index notice's place on a listing searched by ENS name, where the
 *  name's lookup did not answer and the index was not asked (ui-jobs 906). */
export function EnsLookupNotice({
  name,
  onRetry,
  className = "text-sm text-rb-500",
}: {
  name: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <p className={className} data-ens-lookup-failed="" data-anatomy="H17.1">
      The ENS lookup for {name} did not answer.{" "}
      <button type="button" onClick={onRetry} className={RETRY}>
        Retry
      </button>
    </p>
  );
}
