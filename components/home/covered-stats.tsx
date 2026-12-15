import type { CoveredPositions } from "@/lib/home/covered-positions";
import type { HomeStats } from "@/lib/home/home-stats";
import { formatValueHeld, spokenValueHeld, type ValueHeld } from "@/lib/home/value-held";
import { countedChainNames } from "@/lib/home/counted-protocols";
import { formatMonthDay } from "@/lib/date";

// The roster counted, as /about/figures states it: the home claim restated
// (CoveredClaim) and its open/closed caption (CoveredCaption). The home page
// shows the count in its directory heading (components/home/directory-heading.tsx,
// ui-jobs 1040; until then a band of its own, CoveredStats). Fixed "en-US"
// grouping so the server and client render identical text.

/** The production chains the count is drawn from — the same set the loader
 *  sums over (`COUNTED_PROTOCOLS`). */
const COUNTED_SCOPE = countedChainNames();

/**
 * May the wallet clause ride beside the position figures?
 *
 * Only while the two are counted over the SAME explorers. The position figures
 * are fanned out per explorer here (covered-positions-data.ts), so unlaunching
 * one drops it from them; the wallet count and the earliest date are a single
 * roster-wide aggregate the backend does itself
 * (rails-server-onboarding `/api/stats/overview`), and this repo cannot narrow
 * it. Until that aggregate is scoped to the same set, one sentence would state
 * two figures over two different rosters — a wallet count that includes
 * explorers the site does not link, read as if it described the positions
 * beside it.
 *
 * `walletCountProtocols` is the backend saying how many explorers fed its
 * figure, so the comparison is the backend's own answer against ours. It
 * closes on its own the moment the two agree — no flag to remember, and the
 * failure is a missing sentence rather than a wrong number.
 */
function walletClauseIsInScope(covered: CoveredPositions, stats: HomeStats | null): stats is HomeStats {
  return stats !== null && stats.walletCountProtocols === covered.protocolCount;
}

/** The home heading restated as the claim /about/figures backs, the page's
 *  first line (ui-jobs 785). */
export function CoveredClaim({ covered, valueHeld }: { covered: CoveredPositions; valueHeld: ValueHeld | null }) {
  return (
    <>
      The home page says Rails explores{" "}
      <span className="font-semibold tabular-nums">{covered.totalPositions.toLocaleString("en-US")}</span> positions
      across {COUNTED_SCOPE} DeFi.
      {valueHeld && (
        <>
          {" "}
          The open ones hold{" "}
          <span className="font-semibold tabular-nums" aria-label={spokenValueHeld(valueHeld.totalUsd)}>
            {formatValueHeld(valueHeld.totalUsd)}
          </span>
          .
        </>
      )}{" "}
      This page shows how those figures are counted.
    </>
  );
}

/** The open and closed counts, and the wallets where they are in scope: the
 *  caption /about/figures opens with. Drawn here so the wallet-clause rule
 *  (`walletClauseIsInScope`) stays beside the figures it guards. */
export function CoveredCaption({ covered, stats }: { covered: CoveredPositions; stats: HomeStats | null }) {
  const walletClause = walletClauseIsInScope(covered, stats) ? stats : null;
  return (
    <>
      <span className="tabular-nums text-foreground">{covered.openPositions.toLocaleString("en-US")}</span> open and{" "}
      <span className="tabular-nums text-foreground">{covered.closedPositions.toLocaleString("en-US")}</span> closed,
      replayed from chain events in each protocol&rsquo;s own model of a position
      {walletClause && (
        <>
          , across{" "}
          <span className="tabular-nums text-foreground">{walletClause.walletCount.toLocaleString("en-US")}</span>{" "}
          wallets reaching back to{" "}
          <span className="text-foreground">{formatEarliestDate(walletClause.earliestTransactionAt)}</span>
        </>
      )}
      .
    </>
  );
}

/**
 * UTC-fixed so the server (ISR regeneration) and client render identical text
 * regardless of either one's local timezone — the same reasoning as the
 * "en-US" fix on the number formatting above, applied to a date this time.
 */
function formatEarliestDate(iso: string): string {
  const date = new Date(iso);
  return `${formatMonthDay(date)}, ${date.getUTCFullYear()}`;
}
