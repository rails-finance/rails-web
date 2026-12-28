// When the figures beside it were read ("Counted 28 Dec 09:12 UTC"), for a static page, whose first
// reader after a quiet spell is given the last render, whatever its age. The time in words, the same
// from the server and in the browser.

import { stampTime } from "@/lib/shared/recency-reading";

export function ReadTimeLine({
  at,
  verb = "Read",
  className = "",
}: {
  /** Unix seconds; null draws nothing. */
  at: number | null | undefined;
  verb?: string;
  className?: string;
}) {
  if (at == null) return null;
  return (
    <p className={`text-xs tabular-nums text-rb-500 ${className}`} data-read-time={at} data-prov-exempt="">
      {verb} {stampTime(at)}
    </p>
  );
}
