// The CoW proxies' Cache-Control (ui-jobs 988): a failure is never cached. An
// answer the server sent no-store stays no-store through the proxy, and so does
// one whose body carries `adapterTrades`, `ethflowTrades`, `adapter_trades` or
// `ethflow_trades` "unread", or `numbered` "unread" or "too_heavy". The proxies'
// error answers are sent no-store on their own.
// Pure, and imports nothing through `@/`: scripts/test loads it directly.

/** Whether the server's Cache-Control forbids storing. */
export const cowUpstreamNoStore = (header: string | null | undefined): boolean => /\bno-store\b/i.test(header ?? "");

/** Whether a trades page, tokens answer or rail answer says a part of it was not read. */
export function cowAnswerUnread(body: Record<string, unknown> | null | undefined): boolean {
  if (!body) return true;
  return (
    body.adapterTrades === "unread" ||
    body.ethflowTrades === "unread" ||
    body.numbered === "unread" ||
    body.numbered === "too_heavy" ||
    body.adapter_trades === "unread" ||
    body.ethflow_trades === "unread"
  );
}

/** The proxy's Cache-Control for an answer. */
export function cowProxyCacheControl(
  upstreamNoStore: boolean,
  body: Record<string, unknown> | null,
  maxAge: number,
): string {
  return upstreamNoStore || cowAnswerUnread(body) ? "no-store" : `private, max-age=${maxAge}`;
}
