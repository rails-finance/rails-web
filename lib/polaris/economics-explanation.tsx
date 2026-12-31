// The PSM outcome for a Polaris CDP: the net PSM shares' effect on its
// equity, as a sentence (the markdown export) and as a bullet of the Lifetime
// flows Explanation's Totals. Third person; the market's own unit.

import type { ReactNode } from "react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatExact } from "@/lib/utils/format";
import { polarisPsmOutcomeAtFeed, type PolarisLifetime } from "./economics";
import { AmountText } from "@/components/shared/amount-text";
import { sentenceWords } from "@/lib/shared/sentence-words";
import { formatCompact } from "@/lib/shared/format-compact";
import { POLARIS_CDP_NOTES } from "./receipt-notes";
import { printCount } from "@/lib/shared/plural";

const DUST = 1e-9;

const signedText = (n: number, unit: string): string => `${n >= 0 ? "+" : "−"}${formatCompact(Math.abs(n))} ${unit}`;

/** Whether this CDP has any PSM-share activity worth a sentence — either kind
 *  of share priced at settle, or a share row still waiting on a price. */
function hasPsmOutcome(lifetime: PolarisLifetime): boolean {
  return (
    Math.abs(lifetime.psmRedemptionEffectAtSettle) > DUST ||
    Math.abs(lifetime.psmMintEffectAtSettle) > DUST ||
    lifetime.psmRowsUnpriced > 0
  );
}

/** The PSM outcome's words, for the page and its copy; `shown` draws a figure. */
function psmOutcomeWords(
  lifetime: PolarisLifetime,
  pethInDebt: number | undefined,
  shown: (effect: number, at: "settled" | "now") => ReactNode,
): ReactNode {
  const todayEffect = pethInDebt != null ? (polarisPsmOutcomeAtFeed(lifetime, pethInDebt)?.value ?? null) : null;
  return (
    <>
      Priced at each event, the market&rsquo;s trades changed this position&rsquo;s equity by{" "}
      {shown(lifetime.psmEffectAtSettle, "settled")}
      {todayEffect != null && <>, and at the price now by {shown(todayEffect, "now")}</>}
      {lifetime.psmRowsUnpriced > 0 && (
        <>
          , leaving out{" "}
          {lifetime.psmRowsUnpriced === 1 ? "one event" : `${printCount(lifetime.psmRowsUnpriced)} events`} with no
          price
        </>
      )}
      .
    </>
  );
}

/** The PSM outcome as one line, for a copy whose page draws no flows. */
export function polarisPsmOutcomeSentence(
  lifetime: PolarisLifetime,
  stable: string,
  pethInDebt?: number,
): string | null {
  if (!hasPsmOutcome(lifetime)) return null;
  return sentenceWords(psmOutcomeWords(lifetime, pethInDebt, (effect) => signedText(effect, stable)));
}

/** The PSM outcome, a bullet of the Lifetime flows Explanation's Totals — the
 *  Polaris mirror of `liquityRedemptionOutcome`. Each
 *  figure carries its receipt. Never a verdict: "changed the CDP's equity at the feed" is the
 *  phrase, not "profit" or "P&L" — a PSM share is not this CDP's own trade,
 *  and an open CDP's own position is not scored here. */
export function polarisPsmOutcome(lifetime: PolarisLifetime, stable: string, pethInDebt?: number): ReactNode {
  if (!hasPsmOutcome(lifetime)) return undefined;

  const signed = (n: number) => (
    <span className="whitespace-nowrap font-medium tabular-nums">
      {n >= 0 ? "+" : "−"}
      <AmountText value={Math.abs(n)} format="compact" /> {stable}
    </span>
  );

  const effectProv: Provenance = {
    kind: "derived",
    summary:
      "This position's equity change from peg stability module (PSM) shares — valued at the feed at the end of the block each share settled onto this position at its own event, never the price the PSM's own mints or redemptions used (the share accrued between events at a different price, and the settling block's own feed is what this position's equity is judged against). Each row's share is the net of every mint and redemption since the previous event; its effect is the pETH it added or took × that feed, minus the debt it added or cleared.",
    words: POLARIS_CDP_NOTES.psmOutcome,
    formula: "rows whose net share took pETH + rows whose net share added pETH",
    inputs: [
      {
        label: "rows whose net share took pETH",
        value: formatExact(lifetime.psmRedemptionEffectAtSettle),
        kind: "derived",
        note: "Σ over rows whose net PSM share moved the collateral down (or, with no collateral leg, the debt)",
      },
      {
        label: "rows whose net share added pETH",
        value: formatExact(lifetime.psmMintEffectAtSettle),
        kind: "derived",
        note: "Σ over rows whose net PSM share moved the collateral up (or, with no collateral leg, the debt)",
      },
      ...(lifetime.psmRowsUnpriced > 0
        ? [
            {
              label: "rows with no price yet",
              value: printCount(lifetime.psmRowsUnpriced),
              kind: "derived" as const,
              note: "PSM-share rows omitted from the sum until the oracle-at-block lane prices their block",
            },
          ]
        : []),
    ],
  };

  const todayProv = pethInDebt != null ? polarisPsmOutcomeAtFeedProv(lifetime, stable, pethInDebt) : null;

  return (
    // A bullet of the Lifetime flows Explanation's Totals.
    <li className="flex items-start gap-2" data-flows-outcome="psm">
      <span aria-hidden className="select-none">
        •
      </span>
      <span className="min-w-0">
        {psmOutcomeWords(lifetime, pethInDebt, (effect, at) => {
          const info = at === "settled" ? effectProv : todayProv;
          return info ? (
            <Prov info={info} value={formatExact(effect)}>
              {signed(effect)}
            </Prov>
          ) : (
            signed(effect)
          );
        })}
      </span>
    </li>
  );
}

/** The receipt for the lifetime PSM legs at the latest feed: the figure the
 *  card's "PSM outcome at the feed" stat, this panel's bullet and the markdown
 *  state. Null on a CDP no PSM share reached. */
export function polarisPsmOutcomeAtFeedProv(
  lifetime: PolarisLifetime,
  stable: string,
  pethInDebt: number,
): Provenance | null {
  const at = polarisPsmOutcomeAtFeed(lifetime, pethInDebt);
  if (!at) return null;
  return {
    kind: "chain-derived",
    summary: `The same PSM legs at the latest block's feed price — the net pETH peg stability module (PSM) shares moved over the position's life, priced at the pETH/${stable} feed, minus the net debt they moved.`,
    words: POLARIS_CDP_NOTES.psmOutcomeNow,
    formula: "net pETH from PSM × latest block's feed price − net debt from PSM",
    inputs: [
      {
        label: "pETH from PSM mints",
        value: formatExact(lifetime.collFromPsm),
        kind: "derived",
        note: "added at its events",
      },
      {
        label: "pETH to PSM redemptions",
        value: formatExact(lifetime.collToPsm),
        kind: "derived",
        note: "taken at its events",
      },
      {
        label: `${stable} from PSM mints`,
        value: formatExact(lifetime.debtFromPsm),
        kind: "derived",
        note: "debt added at its events",
      },
      {
        label: `${stable} cleared by PSM redemptions`,
        value: formatExact(lifetime.debtToPsm),
        kind: "derived",
        note: "debt cleared at its events",
      },
      {
        label: "net pETH from PSM",
        value: formatExact(at.netColl),
        kind: "derived",
        note: "pETH from PSM mints − pETH to PSM redemptions",
      },
      {
        label: "net debt from PSM",
        value: formatExact(at.netDebt),
        kind: "derived",
        note: `${stable} from PSM mints − ${stable} cleared by PSM redemptions`,
      },
      {
        label: "latest block's feed price",
        value: formatExact(pethInDebt),
        kind: "chain-derived",
        pclass: "oracle",
        note: `pETH in ${stable}, the market's own price feed at head`,
      },
    ],
  };
}
